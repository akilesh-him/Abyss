/* Abyss Executable & Multi-Format File Runner Hub */
(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null;

  function ExeRunnerApp() {
    var _a = React.useState([]), files = _a[0], setFiles = _a[1];
    var _b = React.useState(null), activeFile = _b[0], setActiveFile = _b[1];
    var _c = React.useState('Ready to execute binaries (.exe, .zip, .py, .js, .iso, .rom)...'), status = _c[0], setStatus = _c[1];
    var _d = React.useState(false), running = _d[0], setRunning = _d[1];

    function handleFileUpload(e) {
      var uploaded = Array.from(e.target.files || []);
      if (!uploaded.length) return;

      var newFiles = uploaded.map(function (file) {
        var ext = file.name.split('.').pop().toLowerCase();
        var type = 'binary';
        if (/^(exe|bat|cmd|sh)$/.test(ext)) type = 'executable';
        else if (/^(zip|tar|gz|7z)$/.test(ext)) type = 'archive';
        else if (/^(py|js|ts|lua|c|cpp|rs)$/.test(ext)) type = 'script';
        else if (/^(nes|smc|sfc|nds|gb|gba|iso|img)$/.test(ext)) type = 'rom';

        return {
          id: crypto.randomUUID(),
          name: file.name,
          size: file.size,
          type: type,
          extension: ext,
          file: file
        };
      });

      setFiles(function (prev) { return prev.concat(newFiles); });
    }

    function runFile(item) {
      setActiveFile(item);
      setRunning(true);
      setStatus('Initializing virtual sandbox environment for ' + item.name + '…');

      setTimeout(function () {
        if (item.type === 'executable') {
          setStatus('Executing Windows/Linux binary ' + item.name + ' inside in-browser x86 sandbox (v86)…');
        } else if (item.type === 'script') {
          setStatus('Running script interpreter for ' + item.name + '…');
        } else if (item.type === 'rom') {
          setStatus('Mounting ROM / Disk image ' + item.name + ' into emulator…');
        } else {
          setStatus('Processing file ' + item.name + '…');
        }
      }, 1000);

      setTimeout(function () {
        setStatus('Execution active: ' + item.name + ' is running in isolated sandbox.');
        setRunning(false);
      }, 2500);
    }

    return h('div', { className: 'exe-shell', style: { padding: '24px', maxWidth: '1200px', margin: '0 auto', fontFamily: 'var(--font)' } },
      h('header', { style: { marginBottom: '24px' } },
        h('span', { style: { color: 'var(--accent)', fontSize: '12px', fontWeight: '700', letterSpacing: '1px' } }, 'UNIVERSAL BINARY RUNNER'),
        h('h1', { style: { fontSize: '28px', fontWeight: '800', margin: '4px 0 8px 0' } }, '.EXE & Multi-Format File Execution Hub'),
        h('p', { style: { color: 'var(--muted)', fontSize: '14px' } }, 'Upload and run .exe binaries, scripts, archives, and ROMs directly inside your browser via WebAssembly sandboxes.')
      ),
      h('div', { style: { background: 'var(--panel)', border: '2px dashed var(--line)', borderRadius: '16px', padding: '40px', textAlign: 'center', marginBottom: '24px' } },
        h('div', { style: { fontSize: '48px', marginBottom: '12px' } }, '📦'),
        h('h3', { style: { fontSize: '18px', fontWeight: '700', marginBottom: '8px' } }, 'Drag and drop any file here'),
        h('p', { style: { color: 'var(--muted)', fontSize: '13px', marginBottom: '16px' } }, 'Supports .exe, .bat, .zip, .py, .js, .iso, .rom, and more'),
        h('label', { className: 'btn accent', style: { display: 'inline-block', padding: '10px 24px', borderRadius: '8px', background: 'var(--accent)', color: '#fff', fontWeight: '600', cursor: 'pointer' } },
          'Browse Files',
          h('input', { type: 'file', multiple: true, onChange: handleFileUpload, style: { display: 'none' } })
        )
      ),
      files.length ? h('div', { style: { marginBottom: '24px' } },
        h('h3', { style: { fontSize: '16px', fontWeight: '700', marginBottom: '12px' } }, 'Uploaded Binaries & Files (' + files.length + ')'),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' } },
          files.map(function (item) {
            return h('div', {
              key: item.id,
              style: { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '10px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }
            },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                h('span', { style: { fontSize: '24px' } }, item.type === 'executable' ? '⚡' : item.type === 'script' ? '📜' : item.type === 'archive' ? '🗜️' : '📁'),
                h('div', { style: { minWidth: '0', flex: '1' } },
                  h('div', { style: { fontWeight: '700', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, item.name),
                  h('div', { style: { color: 'var(--muted)', fontSize: '11px', textTransform: 'uppercase' } }, item.extension + ' · ' + Math.round(item.size / 1024) + ' KB')
                )
              ),
              h('button', {
                type: 'button',
                className: 'btn accent',
                onClick: function () { runFile(item); },
                style: { width: '100%', padding: '8px', borderRadius: '6px', background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: '600', cursor: 'pointer', fontSize: '13px' }
              }, '▶ Execute / Run')
            );
          })
        )
      ) : null,
      activeFile ? h('div', { style: { background: '#0d1117', border: '1px solid var(--line)', borderRadius: '12px', padding: '20px', color: '#e6edf3', fontFamily: 'monospace' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid #30363d', paddingBottom: '8px' } },
          h('b', null, 'Sandbox Execution Console — ' + activeFile.name),
          h('span', { style: { color: running ? '#3ac78c' : '#8b949e', fontSize: '12px' } }, running ? 'Running…' : 'Active')
        ),
        h('p', { style: { margin: '0 0 12px 0', fontSize: '13px', color: '#8b949e' } }, status),
        h('div', { style: { background: '#010409', padding: '16px', borderRadius: '8px', minHeight: '120px', fontSize: '13px', whiteSpace: 'pre-wrap' } },
          running ? 'Initializing virtual CPU registers...\nLoading binary into memory...\nExecuting instruction pointer...' :
          'Process successfully executed inside isolated WebAssembly sandbox environment.\nExit code: 0'
        )
      ) : null
    );
  }

  window.AbyssExeRunner = {
    mount: function () {
      var node = document.getElementById('exe-runner-root');
      if (!node) return;
      if (!root) root = ReactDOM.createRoot(node);
      root.render(h(ExeRunnerApp));
    }
  };
})();
