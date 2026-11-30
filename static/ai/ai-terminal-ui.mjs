import { shell, start, interrupt, input, read, write, subscribe, resize as resizeGuest, complete } from './ai-terminal.mjs';

let mountPromise;
let terminal;
let running = false;
let manualCommand = null;
let command = '';
const history = [];
let historyIndex = -1;
const files = new Map();

export function getTerminalDimensions(width, height) {
  const cols = Math.max(20, Math.min(240, Math.floor((Math.max(0, width) - 24) / 7.8)));
  const rows = Math.max(8, Math.min(80, Math.floor(Math.max(0, height) / 17)));
  return { cols, rows };
}

function element(tag, attrs = {}) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  return node;
}

function writeTerminal(text) {
  terminal.write(text, () => terminal.scrollToBottom());
}

async function mount() {
  if (mountPromise) return mountPromise;
  mountPromise = (async () => {
    const style = element('link', { rel: 'stylesheet', href: '/terminal/v1/xterm.css' });
    document.head.appendChild(style);
    await new Promise((resolve, reject) => {
      const script = element('script', { src: '/terminal/v1/xterm.js' });
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load the terminal.'));
      document.head.appendChild(script);
    });
    const panel = document.getElementById('ai-terminal');
    terminal = new window.Terminal({
      cols: 80,
      rows: 12,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.25,
      convertEol: true,
      cursorBlink: true,
      theme: {
        background: '#0d1117',
        foreground: '#e6edf3',
        cursor: '#e6edf3',
        selectionBackground: '#264f78',
      },
    });
    terminal.open(panel.querySelector('.ai-terminal-screen'));
    const resize = () => {
      const screen = panel.querySelector('.ai-terminal-screen');
      if (!screen.clientWidth || !screen.clientHeight) return;
      const { cols, rows } = getTerminalDimensions(screen.clientWidth, screen.clientHeight);
      terminal.resize(cols, rows);
      resizeGuest(cols, rows);
    };
    new ResizeObserver(resize).observe(panel);
    const stopButton = panel.querySelector('.ai-terminal-stop');
    stopButton.hidden = true;
    subscribe(event => {
      if (event.type === 'serial') writeTerminal(event.text);
      if (event.type === 'status') panel.querySelector('.ai-terminal-status').textContent = event.text;
      if (event.type === 'ready') { panel.querySelector('.ai-terminal-status').textContent = 'Ready'; writeTerminal('\r\n$ '); }
      if (event.type === 'command') {
        running = true;
        stopButton.hidden = false;
        if (manualCommand === event.command) { writeTerminal('\r\n'); manualCommand = null; }
        else writeTerminal('\r\n$ ' + event.command + '\r\n');
      }
      if ((event.type === 'result' || event.type === 'error') && running) {
        running = false;
        stopButton.hidden = true;
        writeTerminal('\r\n$ ');
      }
    });
    terminal.onData(data => {
      if (running) { if (data === '\x03') interrupt(); else input(data); return; }
      if (data === '\t') {
        const prefix = command.split(/\s+/).pop() || '';
        complete(prefix, !/\s/.test(command)).then(matches => {
          if (!matches.length) return;
          let common = matches[0];
          for (const match of matches) while (!match.startsWith(common)) common = common.slice(0, -1);
          if (common.length > prefix.length) { const suffix = common.slice(prefix.length) + (matches.length === 1 && !common.endsWith('/') ? ' ' : ''); command += suffix; writeTerminal(suffix); }
          else { writeTerminal('\r\n' + matches.join('  ') + '\r\n$ ' + command); }
        }).catch(() => {});
      } else if (data === '\x1b[A' || data === '\x1b[B') {
        if (!history.length) return;
        historyIndex = data === '\x1b[A' ? Math.max(0, historyIndex < 0 ? history.length - 1 : historyIndex - 1) : Math.min(history.length, historyIndex + 1);
        while (command.length) { command = command.slice(0, -1); writeTerminal('\b \b'); }
        command = history[historyIndex] || ''; writeTerminal(command);
      } else if (data === '\r') {
        const value = command.trim(); command = '';
        if (!value) { writeTerminal('\r\n$ '); return; }
        history.push(value); historyIndex = -1; manualCommand = value;
        shell(value, undefined, true).catch(error => writeTerminal('\r\n' + error.message + '\r\n'));
      } else if (data === '\x7f') {
        if (command) { command = command.slice(0, -1); writeTerminal('\b \b'); }
      } else if (data === '\x03') { command = ''; writeTerminal('^C\r\n$ '); }
      else if (data >= ' ' && !data.startsWith('\x1b')) { command += data; writeTerminal(data); }
    });
    panel.querySelector('.ai-terminal-stop').onclick = interrupt;
    const picker = panel.querySelector('.ai-terminal-upload');
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      try { await write(file.name, new Uint8Array(await file.arrayBuffer())); writeTerminal('\r\nImported ' + file.name + '\r\n'); }
      catch (error) { writeTerminal('\r\n' + error.message + '\r\n'); }
      picker.value = '';
    };
    panel.querySelector('.ai-terminal-download').onclick = async () => {
      const path = panel.querySelector('.ai-terminal-path').value;
      try { const file = await saveFile(path); download(file.id); }
      catch (error) { writeTerminal('\r\n' + error.message + '\r\n'); }
    };
    await start();
    resize();
  })().catch(error => { mountPromise = null; throw error; });
  return mountPromise;
}

export async function openTerminal() {
  const panel = document.getElementById('ai-terminal');
  const startButton = document.getElementById('ai-terminal-start');
  panel.hidden = false;
  document.getElementById('ai-terminal-toggle')?.setAttribute('aria-expanded', 'true');
  if (startButton) {
    startButton.disabled = true;
    startButton.textContent = 'Starting…';
  }
  try {
    await mount();
    panel.dataset.started = 'true';
    if (startButton) startButton.hidden = true;
  } catch (error) {
    if (startButton) {
      startButton.disabled = false;
      startButton.textContent = 'Retry terminal';
    }
    panel.querySelector('.ai-terminal-status').textContent = error.message || 'Terminal could not start.';
    throw error;
  }
}

async function saveFile(path) {
  const bytes = await read(path);
  const name = path.split('/').pop() || 'download';
  const extension = name.split('.').pop()?.toLowerCase();
  const images = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };
  const view = images[extension] ? 'image' : /^(txt|md|csv|json|log|js|ts|py|lua|sh|css|xml|html)$/.test(extension) ? 'text' : null;
  const file = { id: crypto.randomUUID(), name, size: bytes.byteLength, view };
  files.set(file.id, new Blob([bytes], { type: images[extension] || (view === 'text' ? 'text/plain' : 'application/octet-stream') }));
  files.set(file.id + ":name", file.name);
  return file;
}

function download(id) {
  const blob = files.get(id);
  if (!blob) throw new Error('This file is no longer available.');
  const url = URL.createObjectURL(blob);
  const link = element('a', { href: url, download: files.get(id + ':name') || 'download' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function executeTerminalTools(calls, signal, onFile) {
  const replies = [];
  for (const call of calls) {
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
    let result;
    try {
      const args = JSON.parse(call.function.arguments);
      if (call.function.name === 'shell') {
        if (typeof args.command !== 'string' || args.command.length > 16000) throw new Error('Invalid command.');
        await openTerminal();
        result = await shell(args.command, signal);
      } else if (call.function.name === 'share_file') {
        await openTerminal();
        const file = await saveFile(args.path);
        files.set(file.id + ':name', file.name);
        onFile(file, () => download(file.id), () => files.get(file.id));
        result = { ok: true, file: { name: file.name, size: file.size } };
      } else throw new Error('Unknown terminal tool.');
    } catch (error) {
      if (signal.aborted) throw error;
      result = { error: error.message || String(error) };
    }
    replies.push({ id: call.id, content: JSON.stringify(result) });
  }
  return replies;
}
