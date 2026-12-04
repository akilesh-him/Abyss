let worker;
let localWs = null;
let localConnected = false;
const pending = new Map();
const commands = new Set();
const listeners = new Set();
let transcript = '';
let status = 'Not started';

function notifyListeners(data) {
  for (const listener of listeners) listener(data);
}

function initLocalBridge() {
  if (localWs) return localWs;
  try {
    // The bridge binds 127.0.0.1:3000 (see src/local-terminal-server.mjs), so
    // the page's own host/port must not be reused here.
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + '127.0.0.1:3000');
    ws.onopen = () => {
      localConnected = true;
      status = 'Connected to local shell';
      notifyListeners({ type: 'status', text: status });
      notifyListeners({ type: 'ready' });
      console.log('[Terminal] Connected to local WebSocket bridge (ws://localhost:3000)');
    };
    ws.onmessage = ({ data }) => {
      try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'serial') {
          transcript = (transcript + parsed.text).slice(-64000);
          notifyListeners(parsed);
        } else if (parsed.type === 'status') {
          status = parsed.text;
          notifyListeners(parsed);
        }
      } catch (e) {
        transcript = (transcript + data).slice(-64000);
        notifyListeners({ type: 'serial', text: data });
      }
    };
    ws.onclose = () => {
      // Drop the handle even when the connection never opened, otherwise a
      // failed bridge would be reused forever and never retried.
      localWs = null;
      if (localConnected) {
        localConnected = false;
        status = 'Local shell disconnected (falling back to sandbox)';
        notifyListeners({ type: 'status', text: status });
        console.log('[Terminal] Local WebSocket bridge disconnected.');
      }
    };
    ws.onerror = () => {
      localConnected = false;
    };
    localWs = ws;
    return ws;
  } catch (e) {
    return null;
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  listener({ type: 'status', text: status });
  if (transcript) listener({ type: 'serial', text: transcript });
  // Try connecting local bridge on subscribe if not connected
  if (!localConnected) initLocalBridge();
  return () => listeners.delete(listener);
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker('/terminal/v1/terminal-worker.js', { name: 'Abyss Linux sandbox' });
  worker.onmessage = ({ data }) => {
    if (localConnected) return; // Ignore worker if local shell is active
    if (data.type === 'serial') transcript = (transcript + data.text).slice(-64000);
    if (data.type === 'status') status = data.text;
    if (data.type === 'ready') status = 'Ready';
    for (const listener of listeners) listener(data);
    if (data.id && (data.type === 'result' || data.type === 'error')) {
      commands.delete(data.id);
      const request = pending.get(data.id);
      if (request) {
        pending.delete(data.id);
        if (data.type === 'error') request.reject(new Error(data.error));
        else request.resolve(data.result);
      }
    }
  };
  worker.onerror = () => {
    if (localConnected) return;
    for (const request of pending.values()) request.reject(new Error('Linux worker failed. Reload to restart the sandbox.'));
    pending.clear();
    commands.clear();
    status = 'Linux worker failed. Reload to retry.';
    for (const listener of listeners) listener({ type: 'status', text: status });
  };
  return worker;
}

function request(type, data = {}) {
  if (localConnected && localWs && localWs.readyState === WebSocket.OPEN) {
    return Promise.resolve({ ok: true });
  }
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    pending.set(id, { resolve, reject });
    if (type === 'shell') commands.add(id);
    try { getWorker().postMessage({ type, id, ...data }); }
    catch (error) { pending.delete(id); commands.delete(id); reject(error); }
  });
}

export function interrupt() {
  if (localConnected && localWs && localWs.readyState === WebSocket.OPEN) {
    try { localWs.send(JSON.stringify({ type: 'stdin', text: '\x03' })); } catch (e) {}
    return;
  }
  for (const id of commands) worker?.postMessage({ type: 'interrupt', id });
}

export async function shell(command, signal, manual = false) {
  if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
  if (localConnected && localWs && localWs.readyState === WebSocket.OPEN) {
    localWs.send(JSON.stringify({ type: 'command', command: command + '\r\n' }));
    return { ok: true };
  }
  const stop = () => interrupt();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const result = await request('shell', { command, terminal: manual, timeout: manual ? 300000 : 15000 });
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    return result;
  } finally { signal?.removeEventListener('abort', stop); }
}

export function start() {
  initLocalBridge();
  return request('boot');
}

function safePath(path) {
  const relative = String(path || '').trim().replace(/^sandbox:/, '').replace(/^\/mnt\/slipstream\//, '').replace(/^\.\//, '');
  if (!relative || relative.startsWith('/') || relative.length > 200 || relative.split('/').some(part => part === '..' || !part))
    throw new Error('Use a relative path inside /mnt/slipstream.');
  return relative;
}

export async function read(path) {
  if (localConnected) throw new Error('File read via local shell not supported in bridge mode.');
  return request('read', { path: safePath(path) });
}
export async function write(path, bytes) {
  if (localConnected) throw new Error('File write via local shell not supported in bridge mode.');
  if (bytes.byteLength > 4 * 1024 * 1024) throw new Error('Files are limited to 4 MB.');
  await request('write', { path: safePath(path), bytes });
}

export function input(text) {
  if (localConnected && localWs && localWs.readyState === WebSocket.OPEN) {
    localWs.send(JSON.stringify({ type: 'stdin', text }));
    return;
  }
  worker?.postMessage({ type: 'stdin', text });
}

export function resize(cols, rows) {
  if (localConnected && localWs && localWs.readyState === WebSocket.OPEN) {
    localWs.send(JSON.stringify({ type: 'resize', cols, rows }));
    return;
  }
  worker?.postMessage({ type: 'resize', cols, rows });
}

export async function complete(prefix, commandsOnly) {
  if (localConnected) return [];
  return request('complete', { prefix, commands: commandsOnly });
}
