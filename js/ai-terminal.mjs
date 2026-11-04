let worker;
const pending = new Map();
const commands = new Set();
const listeners = new Set();
let transcript = '';
let status = 'Not started';

export function subscribe(listener) {
  listeners.add(listener);
  listener({ type: 'status', text: status });
  if (transcript) listener({ type: 'serial', text: transcript });
  return () => listeners.delete(listener);
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker('/terminal/v1/terminal-worker.js', { name: 'Tardigrade Linux sandbox' });
  worker.onmessage = ({ data }) => {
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
    for (const request of pending.values()) request.reject(new Error('Linux worker failed. Reload to restart the sandbox.'));
    pending.clear();
    commands.clear();
    status = 'Linux worker failed. Reload to retry.';
    for (const listener of listeners) listener({ type: 'status', text: status });
  };
  return worker;
}

function request(type, data = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    pending.set(id, { resolve, reject });
    if (type === 'shell') commands.add(id);
    try { getWorker().postMessage({ type, id, ...data }); }
    catch (error) { pending.delete(id); commands.delete(id); reject(error); }
  });
}

export function interrupt() {
  for (const id of commands) worker?.postMessage({ type: 'interrupt', id });
}

export async function shell(command, signal, manual = false) {
  if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
  const stop = () => interrupt();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const result = await request('shell', { command, terminal: manual, timeout: manual ? 300000 : 15000 });
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    return result;
  } finally { signal?.removeEventListener('abort', stop); }
}

export function start() { return request('boot'); }

function safePath(path) {
  const relative = String(path || '').trim().replace(/^sandbox:/, '').replace(/^\/mnt\/slipstream\//, '').replace(/^\.\//, '');
  if (!relative || relative.startsWith('/') || relative.length > 200 || relative.split('/').some(part => part === '..' || !part))
    throw new Error('Use a relative path inside /mnt/slipstream.');
  return relative;
}

export async function read(path) { return request('read', { path: safePath(path) }); }
export async function write(path, bytes) {
  if (bytes.byteLength > 4 * 1024 * 1024) throw new Error('Files are limited to 4 MB.');
  await request('write', { path: safePath(path), bytes });
}

export function input(text) { worker?.postMessage({ type: 'stdin', text }); }

export function resize(cols, rows) { worker?.postMessage({ type: 'resize', cols, rows }); }
export async function complete(prefix, commandsOnly) { return request('complete', { prefix, commands: commandsOnly }); }
