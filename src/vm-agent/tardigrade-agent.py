#!/usr/bin/env python3
"""Tardigrade per-user sandbox agent for the XCloud Linux VMs.

Docker cannot run inside the XCloud VMs: they are unprivileged containers
(CapEff=0) and the cgroup v2 hierarchy cannot be delegated, so the daemon
starts but every container create fails with

    cannot enter cgroup v2 "/sys/fs/cgroup/docker" with domain controllers

This agent provides the same thing without a container runtime. Each visitor
gets:

  * a dedicated Unix account, so the kernel enforces file isolation,
  * a private home directory at /data/users/<name> (0700),
  * a bubblewrap sandbox with user, mount, pid, ipc and uts namespaces,
    all Linux capabilities dropped and a read-only root filesystem,
  * resource caps enforced with rlimits (there are no usable cgroups here),
  * a network namespace that is shared, so users keep internet access.

Only the Python standard library is used so nothing has to be installed.

HTTP API (bind 127.0.0.1, put nginx in front of it):

    GET    /health
    POST   /sessions          {"user": "<key>"}          -> session
    GET    /sessions                                   -> sessions
    DELETE /sessions/<id>                              -> {"ok": true}
    POST   /exec               {"id": ..., "command": ...} -> output
    POST   /shell              {"id": ..., "command": ...} -> streamed PTY
"""

import base64
import errno
import grp
import hashlib
import json
import os
import pty
import re
import resource
import select
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import uuid

HOST = os.environ.get("AGENT_HOST", "127.0.0.1")
PORT = int(os.environ.get("AGENT_PORT", "8085"))
TOKEN = os.environ.get("AGENT_TOKEN", "")
USERS_ROOT = os.environ.get("AGENT_USERS_ROOT", "/data/users")
SESSION_TTL = int(os.environ.get("AGENT_SESSION_TTL", "3600"))

# Per-session caps. There are no usable cgroups on these VMs, so rlimits are
# the only enforcement mechanism available.
MEMORY_BYTES = int(os.environ.get("AGENT_MEMORY_BYTES", str(768 * 1024 * 1024)))
ADDRESS_SPACE_BYTES = int(os.environ.get("AGENT_ADDRESS_SPACE_BYTES", str(768 * 1024 * 1024)))
MAX_PROCESSES = int(os.environ.get("AGENT_MAX_PROCESSES", "256"))
CPU_SECONDS = int(os.environ.get("AGENT_CPU_SECONDS", "600"))
FILE_SIZE_BYTES = int(os.environ.get("AGENT_FILE_SIZE_BYTES", str(512 * 1024 * 1024)))
COMMAND_TIMEOUT = int(os.environ.get("AGENT_COMMAND_TIMEOUT", "30"))

SESSIONS = {}
SESSIONS_LOCK = threading.Lock()


def log(message):
    sys.stderr.write("[tardigrade-agent] %s\n" % message)
    sys.stderr.flush()


def sanitize_user(raw):
    """Map an arbitrary visitor key onto a safe Unix account name."""
    digest = hashlib.sha256(str(raw).encode("utf-8")).hexdigest()[:12]
    slug = re.sub(r"[^a-z0-9]+", "-", str(raw).lower()).strip("-")[:16]
    return "tg_%s_%s" % (slug or "user", digest)


def ensure_user(name):
    """Create the Unix account and its private home, if they do not exist."""
    try:
        pwd = __import__("pwd")
        entry = pwd.getpwnam(name)
    except KeyError:
        home = os.path.join(USERS_ROOT, name)
        os.makedirs(USERS_ROOT, exist_ok=True)
        subprocess.run(
            ["useradd", "--create-home", "--home-dir", home, "--shell", "/bin/bash", name],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.STDOUT,
        )
        entry = __import__("pwd").getpwnam(name)

    home = entry.pw_dir
    os.makedirs(home, exist_ok=True)
    # The home must not be readable by anyone else, otherwise one visitor can
    # read another visitor's files.
    os.chmod(home, 0o700)
    try:
        os.chown(home, entry.pw_uid, entry.pw_gid)
    except PermissionError:
        pass
    return entry


def build_bwrap(entry, command, workdir):
    """The bubblewrap command line that isolates one session."""
    home = entry.pw_dir
    return [
        "bwrap",
        "--unshare-all",
        "--share-net",              # keep internet access
        "--unshare-cgroup",
        "--ro-bind", "/", "/",       # read-only root filesystem
        "--dev", "/dev",
        "--proc", "/proc",
        "--tmpfs", "/tmp",
        "--tmpfs", "/run",
        "--tmpfs", "/home",
        "--dir", "/home/%s" % entry.pw_name,
        "--bind", home, "/home/%s" % entry.pw_name,
        "--chdir", "/home/%s" % entry.pw_name,
        "--setenv", "HOME", "/home/%s" % entry.pw_name,
        "--setenv", "USER", entry.pw_name,
        "--setenv", "SHELL", "/bin/bash",
        "--setenv", "TERM", "xterm-256color",
        "--cap-drop", "ALL",         # drop every Linux capability
        "--new-session",
        "--die-with-parent",
        "/bin/bash", "-lc", command,
    ]


def apply_limits():
    """rlimits are inherited by the child, so this runs in the forked child."""
    resource.setrlimit(resource.RLIMIT_AS, (ADDRESS_SPACE_BYTES, ADDRESS_SPACE_BYTES))
    resource.setrlimit(resource.RLIMIT_NPROC, (MAX_PROCESSES, MAX_PROCESSES))
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
    resource.setrlimit(resource.RLIMIT_FSIZE, (FILE_SIZE_BYTES, FILE_SIZE_BYTES))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    os.setsid()


def drop_to(entry):
    os.setgid(entry.pw_gid)
    os.setgroups([entry.pw_gid])
    os.setuid(entry.pw_uid)
    # The account must never be able to raise its own limits back.
    resource.setrlimit(resource.RLIMIT_NPROC, (MAX_PROCESSES, MAX_PROCESSES))
    resource.setrlimit(resource.RLIMIT_AS, (ADDRESS_SPACE_BYTES, ADDRESS_SPACE_BYTES))


def session_for(user_key):
    name = sanitize_user(user_key)
    with SESSIONS_LOCK:
        for session in SESSIONS.values():
            if session["userKey"] == user_key:
                session["lastUsed"] = time.time()
                return session
    entry = ensure_user(name)
    session = {
        "id": "sbx_" + uuid.uuid4().hex[:12],
        "user": name,
        "userKey": user_key,
        "home": entry.pw_dir,
        "uid": entry.pw_uid,
        "created": time.time(),
        "lastUsed": time.time(),
    }
    with SESSIONS_LOCK:
        SESSIONS[session["id"]] = session
    log("session %s for %s" % (session["id"], name))
    return session


def reap_expired():
    now = time.time()
    with SESSIONS_LOCK:
        for sid in list(SESSIONS):
            if now - SESSIONS[sid]["lastUsed"] > SESSION_TTL:
                del SESSIONS[sid]


def run_exec(session, command, timeout=None):
    """Run one command inside the sandbox and return its output."""
    entry = __import__("pwd").getpwnam(session["user"])
    argv = build_bwrap(entry, command, session["home"])
    timeout = timeout or COMMAND_TIMEOUT
    try:
        proc = subprocess.run(
            argv,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            preexec_fn=lambda: (drop_to(entry), apply_limits()),
            timeout=timeout,
            cwd="/",
        )
        return {
            "code": proc.returncode,
            "stdout": proc.stdout.decode("utf-8", "replace"),
            "stderr": proc.stderr.decode("utf-8", "replace"),
        }
    except subprocess.TimeoutExpired as expired:
        return {
            "code": 124,
            "stdout": (expired.stdout or b"").decode("utf-8", "replace"),
            "stderr": "command timed out after %ss" % timeout,
        }
    except Exception as error:  # noqa: BLE001
        return {"code": 127, "stdout": "", "stderr": str(error)}


def run_shell(session, command):
    """Open a persistent PTY inside the sandbox and stream it back."""
    entry = __import__("pwd").getpwnam(session["user"])
    argv = build_bwrap(entry, command or "/bin/bash -i", session["home"])
    master, slave = pty.openpty()
    proc = subprocess.Popen(
        argv,
        stdin=slave,
        stdout=slave,
        stderr=slave,
        preexec_fn=lambda: (drop_to(entry), apply_limits()),
        close_fds=True,
        start_new_session=False,
        cwd="/",
    )
    os.close(slave)

    def pump():
        try:
            while True:
                ready, _, _ = select.select([master], [], [], 0.2)
                if master in ready:
                    data = os.read(master, 65536)
                    if not data:
                        break
                    yield data
                if proc.poll() is not None:
                    break
        finally:
            try:
                os.close(master)
            except OSError:
                pass

    return proc, pump()


class Handler:
    """A tiny HTTP server. Only the endpoints the app needs."""

    def __init__(self):
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

        agent = self

        class RequestHandler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            server_version = "TardigradeAgent/1.0"

            def log_message(self, fmt, *args):
                log("%s - %s" % (self.address_string(), fmt % args))

            def authorized(self):
                if not TOKEN:
                    return True
                supplied = self.headers.get("X-Tardigrade-Token", "")
                return base64.b64encode(TOKEN.encode()).decode() == supplied or supplied == TOKEN

            def send_json(self, code, payload):
                body = json.dumps(payload).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def read_json(self):
                length = int(self.headers.get("Content-Length", "0") or 0)
                if not length:
                    return {}
                try:
                    return json.loads(self.rfile.read(length).decode("utf-8"))
                except ValueError:
                    return {}

            def do_GET(self):
                if not self.authorized():
                    return self.send_json(401, {"error": "unauthorized"})
                if self.path == "/health":
                    return self.send_json(200, {
                        "ok": True,
                        "sessions": len(SESSIONS),
                        "load": len(SESSIONS),
                        "usersRoot": USERS_ROOT,
                    })
                if self.path == "/sessions":
                    reap_expired()
                    with SESSIONS_LOCK:
                        return self.send_json(200, {"sessions": list(SESSIONS.values())})
                return self.send_json(404, {"error": "not found"})

            def do_POST(self):
                if not self.authorized():
                    return self.send_json(401, {"error": "unauthorized"})
                payload = self.read_json()
                if self.path == "/sessions":
                    key = str(payload.get("user") or "").strip()
                    if not key:
                        return self.send_json(400, {"error": "user is required"})
                    try:
                        return self.send_json(201, {"session": session_for(key)})
                    except Exception as error:  # noqa: BLE001
                        return self.send_json(500, {"error": str(error)})
                if self.path == "/exec":
                    sid = str(payload.get("id") or "")
                    with SESSIONS_LOCK:
                        session = SESSIONS.get(sid)
                    if not session:
                        return self.send_json(404, {"error": "unknown session"})
                    session["lastUsed"] = time.time()
                    result = run_exec(session, str(payload.get("command") or ""))
                    return self.send_json(200, result)
                if self.path == "/shell":
                    sid = str(payload.get("id") or "")
                    with SESSIONS_LOCK:
                        session = SESSIONS.get(sid)
                    if not session:
                        return self.send_json(404, {"error": "unknown session"})
                    session["lastUsed"] = time.time()
                    proc, stream = run_shell(session, str(payload.get("command") or ""))
                    self.send_response(200)
                    self.send_header("Content-Type", "application/octet-stream")
                    self.send_header("Transfer-Encoding", "chunked")
                    self.end_headers()
                    try:
                        for chunk in stream:
                            if not chunk:
                                break
                            self.wfile.write(b"%x\r\n%s\r\n" % (len(chunk), chunk))
                            self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError):
                        pass
                    finally:
                        try:
                            proc.terminate()
                        except OSError:
                            pass
                    self.wfile.write(b"0\r\n\r\n")
                    return
                return self.send_json(404, {"error": "not found"})

            def do_DELETE(self):
                if not self.authorized():
                    return self.send_json(401, {"error": "unauthorized"})
                if self.path.startswith("/sessions/"):
                    sid = self.path.rsplit("/", 1)[-1]
                    with SESSIONS_LOCK:
                        session = SESSIONS.pop(sid, None)
                    return self.send_json(200, {"ok": True, "removed": bool(session)})
                return self.send_json(404, {"error": "not found"})

        self.server = ThreadingHTTPServer((HOST, PORT), RequestHandler)
        self.server.daemon_threads = True


def main():
    if os.geteuid() != 0:
        log("must run as root to manage the per-user accounts")
        return 1
    os.makedirs(USERS_ROOT, exist_ok=True)
    os.chmod(USERS_ROOT, 0o711)  # traversable, but not listable
    agent = Handler()
    log("listening on %s:%d" % (HOST, PORT))
    agent.server.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
