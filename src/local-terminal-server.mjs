import { WebSocketServer } from 'ws';
import { spawn } from 'node:child_process';
import os from 'node:os';

const PORT = 3000;
const wss = new WebSocketServer({ host: '127.0.0.1', port: PORT });

const isWindows = os.platform() === 'win32';
const defaultShell = isWindows ? 'powershell.exe' : (process.env.SHELL || 'bash');

console.log(`[Local Terminal Bridge] Server running on ws://127.0.0.1:${PORT}`);
console.log(`[Local Terminal Bridge] Spawning shell: ${defaultShell}`);

wss.on('connection', (ws, req) => {
  const origin = req.headers.origin;
  // Security guardrail: strict origin check for local dev server / local files.
  // Substring matching would accept hosts like localhost.evil.com, so parse
  // the origin and compare the hostname exactly.
  let allowed = !origin || origin === 'null';
  if (!allowed) {
    try {
      const { hostname, protocol } = new URL(origin);
      allowed =
        ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname) ||
        protocol === 'file:';
    } catch {
      allowed = false;
    }
  }
  if (!allowed) {
    console.warn('[Local Terminal Bridge] Rejected connection from unauthorized origin:', origin);
    ws.close(4003, 'Unauthorized origin');
    return;
  }

  console.log('[Local Terminal Bridge] Client connected from origin:', origin || 'local');

  const shellProcess = spawn(defaultShell, [], {
    shell: true,
    env: process.env,
    cwd: process.cwd(),
  });

  shellProcess.stdout.on('data', (data) => {
    try {
      ws.send(JSON.stringify({ type: 'serial', text: data.toString() }));
    } catch (e) {}
  });

  shellProcess.stderr.on('data', (data) => {
    try {
      ws.send(JSON.stringify({ type: 'serial', text: data.toString() }));
    } catch (e) {}
  });

  shellProcess.on('exit', (code) => {
    console.log('[Local Terminal Bridge] Shell process exited with code:', code);
    try {
      ws.send(JSON.stringify({ type: 'status', text: 'Shell exited with code ' + code }));
      ws.close();
    } catch (e) {}
  });

  ws.on('message', (message) => {
    try {
      const msgStr = message.toString();
      let parsed;
      try {
        parsed = JSON.parse(msgStr);
      } catch (e) {
        parsed = null;
      }

      if (parsed) {
        if (parsed.type === 'stdin' || parsed.type === 'command') {
          const text = parsed.text || parsed.command || '';
          shellProcess.stdin.write(text);
        } else if (parsed.type === 'resize') {
          // Terminal resizing placeholder
        } else {
          shellProcess.stdin.write(msgStr);
        }
      } else {
        shellProcess.stdin.write(msgStr);
      }
    } catch (e) {
      try {
        shellProcess.stdin.write(message.toString());
      } catch (err) {}
    }
  });

  ws.on('close', () => {
    console.log('[Local Terminal Bridge] Client disconnected. Terminating shell process.');
    try {
      shellProcess.kill();
    } catch (e) {}
  });
});
