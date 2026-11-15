import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebContainer } from '@webcontainer/api';
// NOTE: the xterm stylesheet is deliberately NOT imported here.
// Native browser ESM cannot import CSS, and Node cannot either, so the
// stylesheet is loaded with a <link> tag from index.html instead.

let webcontainerInstance = null;
let bootPromise = null;

async function getWebContainer() {
  if (webcontainerInstance) return webcontainerInstance;
  if (bootPromise) return bootPromise;

  bootPromise = (async () => {
    if (!window.crossOriginIsolated) {
      throw new Error(
        'Cross-Origin Isolation is not enabled (window.crossOriginIsolated is false).\r\n' +
        'Please ensure your server sends Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp headers.'
      );
    }
    const instance = await WebContainer.boot();
    await instance.mount({
      'package.json': {
        file: {
          contents: JSON.stringify({
            name: 'sandbox-env',
            type: 'module',
            dependencies: {}
          }, null, 2)
        }
      }
    });
    webcontainerInstance = instance;
    return instance;
  })();

  return bootPromise;
}

export async function mountWebContainerTerminal(containerElement, statusElement) {
  if (!containerElement) return;

  // Clear container
  containerElement.innerHTML = '';

  const terminal = new Terminal({
    convertEol: true,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: 13,
    lineHeight: 1.25,
    cursorBlink: true,
    theme: {
      background: '#0d1117',
      foreground: '#e6edf3',
      cursor: '#e6edf3',
      selectionBackground: '#264f78',
    },
  });

  const fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);
  terminal.open(containerElement);
  fitAddon.fit();

  const resizeObserver = new ResizeObserver(() => {
    try {
      fitAddon.fit();
      if (window._currentShellProcess && terminal.cols && terminal.rows) {
        window._currentShellProcess.resize({ cols: terminal.cols, rows: terminal.rows });
      }
    } catch {}
  });
  resizeObserver.observe(containerElement);

  if (statusElement) statusElement.textContent = 'Booting browser sandbox...';
  terminal.writeln('Booting WebContainer browser sandbox...');

  try {
    const wc = await getWebContainer();
    if (statusElement) statusElement.textContent = 'Starting shell...';
    terminal.writeln('Starting interactive shell (jsh)... Type "npm install <package>" to test.');

    const shellProcess = await wc.spawn('jsh', {
      terminal: {
        cols: terminal.cols,
        rows: terminal.rows,
      }
    });
    window._currentShellProcess = shellProcess;

    shellProcess.output.pipeTo(
      new WritableStream({
        write(data) {
          terminal.write(data);
        }
      })
    );

    const inputWriter = shellProcess.input.getWriter();
    const dataDisposable = terminal.onData((data) => {
      inputWriter.write(data);
    });

    if (statusElement) statusElement.textContent = 'Ready';

    return {
      terminal,
      fitAddon,
      shellProcess,
      dispose: () => {
        dataDisposable.dispose();
        resizeObserver.disconnect();
        try { shellProcess.kill(); } catch {}
        terminal.dispose();
      }
    };
  } catch (error) {
    if (statusElement) statusElement.textContent = 'Sandbox error';
    terminal.writeln('\r\n[Error] ' + error.message);
    throw error;
  }
}
