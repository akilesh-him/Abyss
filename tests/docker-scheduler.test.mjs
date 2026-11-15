/* Multi-VM Docker scheduler and per-user isolation tests.
 *
 * These run against a mock Docker Engine so the suite needs no Docker daemon
 * and no network. They cover:
 *   - endpoint parsing for every supported scheme,
 *   - least-loaded placement across several engines,
 *   - capacity and unhealthy-engine fallback,
 *   - the hardening flags every user container must carry.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

function startFakeEngine({ managedCount = 0, name = "engine" } = {}) {
  const state = {
    managed: Array.from({ length: managedCount }, (_, index) => ({
      Id: `${name}-orphan-${index}`,
      Names: [`/${name}-orphan-${index}`],
      State: "running",
      Labels: { "tardigrade.managed": "true" },
    })),
    created: [],
    deleted: [],
    removed: [],
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;
    const send = (code, body) => {
      const payload = typeof body === "string" ? body : JSON.stringify(body);
      res.writeHead(code, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) });
      res.end(payload);
    };

    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      if (path === "/v1.43/_ping") return send(200, "OK");
      if (path.startsWith("/v1.43/containers/json")) return send(200, state.managed);
      if (path.startsWith("/v1.43/images/create")) return send(200, "");
      if (path.startsWith("/v1.43/containers/create")) {
        const body = raw ? JSON.parse(raw) : {};
        state.created.push(body);
        const id = `${name}-new-${state.created.length}`;
        state.managed.push({
          Id: id,
          Names: [`/${body.Hostname || id}`],
          State: "running",
          Labels: body.Labels || {},
        });
        return send(201, { Id: id, Warnings: [] });
      }
      let match = /^\/v1\.43\/containers\/([^/]+)\/json$/.exec(path);
      if (match) {
        const found = state.managed.find((item) => item.Id === match[1]);
        if (!found) return send(404, { message: "No such container" });
        return send(200, {
          Id: found.Id,
          Name: found.Names[0],
          State: { Running: found.State === "running" },
          NetworkSettings: { IPAddress: "172.17.0.2", Networks: {} },
        });
      }
      if (/^\/v1\.43\/containers\/[^/]+\/(start|stop|restart)$/.test(path)) return send(204, "");
      match = /^\/v1\.43\/containers\/([^/]+)\/exec$/.exec(path);
      if (match) return send(201, { Id: "exec-1" });
      match = /^\/v1\.43\/exec\/([^/]+)\/start$/.exec(path);
      if (match) {
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        const payload = Buffer.from([1, 0, 0, 0, 0, 0, 0, 4, ...Buffer.from("hi\n")]);
        return res.end(payload);
      }
      match = /^\/v1\.43\/exec\/([^/]+)\/json$/.exec(path);
      if (match) return send(200, { ExitCode: 0 });
      match = /^\/v1\.43\/containers\/([^/]+)$/.exec(path);
      if (match && req.method === "DELETE") {
        state.deleted.push(match[1]);
        state.managed = state.managed.filter((item) => item.Id !== match[1]);
        return send(204, "");
      }
      match = /^\/v1\.43\/volumes\/([^/]+)$/.exec(path);
      if (match && req.method === "DELETE") {
        state.removed.push(match[1]);
        return send(204, "");
      }
      return send(404, { message: `unhandled ${path}` });
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, port, state });
    });
  });
}

async function withEnv(vars, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

/**
 * Runs a test body with the environment applied. The module is imported with
 * a cache-busting query so each test gets a fresh instance, and the
 * environment stays in place for the whole body because the module reads
 * configuration lazily.
 */
async function withDocker(vars, fn) {
  return withEnv(vars, async () => {
    const module = await import(`../vm-docker.mjs?v=${Math.random()}`);
    return fn(module);
  });
}

test("parses every supported Docker endpoint scheme", async () => {
  await withDocker(
    {
      VM_DOCKER_HOSTS:
        "https://vm1.example.net:2376,tcp://10.0.0.2:2375,ssh://tardigrade@vm3.example.net:22,unix:///var/run/docker.sock",
    },
    async (docker) => {
      const targets = docker.getDockerTargets();
      assert.equal(targets.length, 4);
      assert.equal(targets[0].kind, "tls");
      assert.equal(targets[0].hostname, "vm1.example.net");
      assert.equal(targets[0].port, 2376);
      assert.equal(targets[1].kind, "tcp");
      assert.equal(targets[2].kind, "ssh");
      assert.equal(targets[2].username, "tardigrade");
      assert.equal(targets[3].kind, "unix");
    },
  );
});

test("places a new user container on the least loaded engine", async () => {
  const busy = await startFakeEngine({ managedCount: 12, name: "busy" });
  const quiet = await startFakeEngine({ managedCount: 2, name: "quiet" });
  try {
    await withDocker(
      {
        VM_DOCKER_HOSTS: `tcp://127.0.0.1:${busy.port},tcp://127.0.0.1:${quiet.port}`,
        VM_DOCKER_CAPACITY: "14",
      },
      async (docker) => {
        const target = await docker.selectDockerTarget();
        assert.ok(target, "a target must be selected");
        assert.equal(target.port, quiet.port, "the least loaded engine must win");
      },
    );
  } finally {
    busy.server.close();
    quiet.server.close();
  }
});

test("skips an engine that is at capacity and an engine that is down", async () => {
  const full = await startFakeEngine({ managedCount: 14, name: "full" });
  const spare = await startFakeEngine({ managedCount: 1, name: "spare" });
  try {
    await withDocker(
      {
        VM_DOCKER_HOSTS: `tcp://127.0.0.1:${full.port},tcp://127.0.0.1:${spare.port}`,
        VM_DOCKER_CAPACITY: "14",
      },
      async (docker) => {
        const target = await docker.selectDockerTarget();
        assert.ok(target, "a target must be selected");
        assert.equal(target.port, spare.port, "a full engine must not be chosen");
      },
    );
  } finally {
    full.server.close();
    spare.server.close();
  }

  await withDocker(
    { VM_DOCKER_HOSTS: "tcp://127.0.0.1:1,tcp://127.0.0.1:2", VM_DOCKER_CAPACITY: "14" },
    async (docker) => {
      assert.equal(await docker.selectDockerTarget(), null, "unreachable engines must not be chosen");
    },
  );
});

test("user containers are isolated, unprivileged and resource capped", async () => {
  const engine = await startFakeEngine({ managedCount: 0, name: "vm" });
  try {
    await withDocker(
      {
        VM_DOCKER_HOSTS: `tcp://127.0.0.1:${engine.port}`,
        VM_DOCKER_CAPACITY: "14",
        VM_DOCKER_MEMORY: "512m",
        VM_DOCKER_NANO_CPUS: "500000000",
        VM_DOCKER_PIDS_LIMIT: "128",
      },
      async (docker) => {
        await docker.createDockerVM({ id: "vm-dkr-abc123", name: "docker-user-abc", owner: "user@example.com" });

        const body = engine.state.created[0];
        assert.ok(body, "a container must be created");
        assert.equal(body.Labels["tardigrade.managed"], "true");
        assert.equal(body.Labels["tardigrade.owner"], "user@example.com");

        const host = body.HostConfig;
        assert.equal(host.Privileged, false, "containers must never be privileged");
        assert.ok(!JSON.stringify(host.Binds || []).includes("docker.sock"), "the Docker socket must never be mounted");
        assert.ok(!JSON.stringify(host.Mounts || []).includes("docker.sock"), "the Docker socket must never be mounted");
        assert.deepEqual(host.CapDrop, ["ALL"], "all Linux capabilities must be dropped");
        assert.ok(host.SecurityOpt.includes("no-new-privileges:true"));
        assert.equal(host.ReadonlyRootfs, true);
        assert.equal(host.Memory, 512 * 1024 * 1024);
        assert.equal(host.NanoCpus, 500000000);
        assert.equal(host.PidsLimit, 128);
        assert.equal(host.MemorySwap, host.Memory, "swap must not let a container grow past its cap");
        assert.equal(host.RestartPolicy.Name, "no");
        assert.ok(host.Tmpfs["/tmp"], "a size limited /tmp must be provided");

        const mounts = JSON.stringify(host.Mounts);
        const binds = JSON.stringify(host.Binds);
        assert.ok(
          mounts.includes("tardigrade-user-") || binds.includes("tardigrade-user-"),
          "the container must get a per-user volume or directory",
        );
      },
    );
  } finally {
    engine.server.close();
  }
});

test("two users never share a volume name", async () => {
  const engine = await startFakeEngine({ managedCount: 0, name: "vm" });
  try {
    await withDocker({ VM_DOCKER_HOSTS: `tcp://127.0.0.1:${engine.port}` }, async (docker) => {
      await docker.createDockerVM({ id: "vm-dkr-aaaaaa", name: "a", owner: "alice@example.com" });
      await docker.createDockerVM({ id: "vm-dkr-bbbbbb", name: "b", owner: "bob@example.com" });
      const [first, second] = engine.state.created.map((body) => JSON.stringify(body.HostConfig));
      assert.notEqual(first, second, "two users must not get the same storage");
    });
  } finally {
    engine.server.close();
  }
});

test("exec runs inside the container and returns its output", async () => {
  const engine = await startFakeEngine({ managedCount: 0, name: "vm" });
  try {
    await withDocker({ VM_DOCKER_HOSTS: `tcp://127.0.0.1:${engine.port}` }, async (docker) => {
      const created = await docker.createDockerVM({ id: "vm-dkr-cccc", name: "c", owner: "carol@example.com" });
      const output = await docker.execDockerCommand({ ...created }, "echo hi");
      assert.match(output, /hi/);
    });
  } finally {
    engine.server.close();
  }
});
