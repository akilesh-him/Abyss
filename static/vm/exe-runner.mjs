/* Abyss Executable & Multi-Format File Runner Hub.
 *
 * Runs what a browser can genuinely run (JavaScript, in a throwaway worker) and
 * says plainly what it cannot. Native binaries need an emulator whose runtime
 * is not shipped in this build, so an .exe here links to the Windows runtime
 * page (win32.html) instead of pretending the file executed.
 */
(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null;

  var SCRIPT_EXT = /^(js|mjs|jsx)$/;
  var NEEDS_RUNTIME = {
    exe: 'A browser cannot execute a native Windows .exe on its own. It needs the BoxedWine x86/Wine runtime on win32.html, and that runtime is not installed in this build.',
    bat: 'Batch files only run inside a Windows shell. Enable the BoxedWine runtime on win32.html to run 16/32-bit Windows programs.',
    cmd: 'Batch files only run inside a Windows shell. Enable the BoxedWine runtime on win32.html to run 16/32-bit Windows programs.',
    sh: 'Shell scripts need a POSIX shell. The Terminal app has one for the desktop filesystem, not for a file you upload here.',
    py: 'Python needs an interpreter compiled to WebAssembly (Pyodide), which is not bundled here. JavaScript runs as-is.',
    zip: 'Archives are containers, not programs. Extract the archive in the Files app, then open what is inside.',
    '7z': 'Archives are containers, not programs. Extract the archive in the Files app, then open what is inside.',
    tar: 'Archives are containers, not programs. Extract the archive in the Files app, then open what is inside.',
    gz: 'Archives are containers, not programs. Extract the archive in the Files app, then open what is inside.',
    iso: 'Disc images need a full PC emulator plus a bootable guest, which this build does not ship.',
    img: 'Disc images need a full PC emulator plus a bootable guest, which this build does not ship.',
    nes: 'ROMs need an emulator core for that console, which this build does not ship.',
    smc: 'ROMs need an emulator core for that console, which this build does not ship.',
    sfc: 'ROMs need an emulator core for that console, which this build does not ship.',
    gb: 'ROMs need an emulator core for that console, which this build does not ship.',
    gba: 'ROMs need an emulator core for that console, which this build does not ship.',
    nds: 'ROMs need an emulator core for that console, which this build does not ship.',
  };

  function classify(file) {
    var ext = file.name.split('.').pop().toLowerCase();
    var type = 'binary';
    if (/^(exe|bat|cmd|sh)$/.test(ext)) type = 'executable';
    else if (/^(zip|tar|gz|7z)$/.test(ext)) type = 'archive';
    else if (/^(py|js|ts|lua|c|cpp|rs)$/.test(ext)) type = 'script';
    else if (/^(nes|smc|sfc|nds|gb|gba|iso|img)$/.test(ext)) type = 'rom';
    return { id: crypto.randomUUID(), name: file.name, size: file.size, type: type, extension: ext, file: file };
  }

  function ExeRunnerApp() {
    var _a = React.useState([]), files = _a[0], setFiles = _a[1];
    var _b = React.useState(null), activeFile = _b[0], setActiveFile = _b[1];
    var _c = React.useState([]), output = _c[0], setOutput = _c[1];
    var _d = React.useState(false), running = _d[0], setRunning = _d[1];
    var workerRef = React.useRef(null);

    React.useEffect(function () {
      return function () {
        if (workerRef.current) workerRef.current.terminate();
      };
    }, []);

    function handleFileUpload(e) {
      var uploaded = Array.from(e.target.files || []);
      if (!uploaded.length) return;
      setFiles(function (prev) { return prev.concat(uploaded.map(classify)); });
    }

    function say(line) {
      setOutput(function (prev) { return prev.concat([line]); });
    }

    function runScript(item, source) {
      setRunning(true);
      say('Running ' + item.name + ' in a throwaway worker (no DOM, no page access).');
      var shim = 'self.console={log:function(){var a=[].slice.call(arguments);' +
        'postMessage({t:"log",m:a.map(function(v){try{return typeof v==="object"?JSON.stringify(v):String(v)}catch(e){return String(v)}}).join(" ")})},' +
        'error:function(){var a=[].slice.call(arguments);postMessage({t:"error",m:a.join(" ")})},warn:function(){},info:function(){}};\n';
      var url = URL.createObjectURL(new Blob([shim + source + '\n;postMessage({t:"done"});\n'], { type: 'text/javascript' }));
      var worker = new Worker(url);
      workerRef.current = worker;
      var finished = false;
      var stop = function (note) {
        if (finished) return;
        finished = true;
        if (note) say(note);
        say('— finished —');
        setRunning(false);
        worker.terminate();
        workerRef.current = null;
        URL.revokeObjectURL(url);
      };
      worker.onmessage = function (event) {
        var data = event.data || {};
        if (data.t === 'log') say(String(data.m));
        else if (data.t === 'error') say('error: ' + String(data.m));
        else if (data.t === 'done') stop();
      };
      worker.onerror = function (event) {
        setOutput(function (prev) { return prev.concat(['error: ' + (event.message || 'the script threw')]); });
        stop('Stopped after an uncaught error.');
      };
      worker.onmessageerror = function () { say('error: could not read a message from the script.'); };
      worker.postMessage('start');
      setTimeout(function () { stop('Stopped after 10 seconds so a runaway loop cannot lock the tab.'); }, 10000);
    }

    function runFile(item) {
      if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
      setActiveFile(item);
      setOutput([]);
      setRunning(false);

      if (SCRIPT_EXT.test(item.extension)) {
        item.file.text().then(function (source) {
          runScript(item, source);
        }).catch(function (err) {
          setOutput(['error: could not read the file (' + err.message + ')']);
        });
        return;
      }

      var why = NEEDS_RUNTIME[item.extension];
      if (!why) {
        why = 'This build has no runtime for .' + item.extension + ' files, so nothing was executed.';
      }
      setOutput([why, item.name + ' was not run.']);
    }

    return h('div', { className: 'exe-shell', style: { padding: '24px', maxWidth: '1200px', margin: '0 auto', fontFamily: 'var(--font)' } },
      h('header', { style: { marginBottom: '24px' } },
        h('span', { style: { color: 'var(--accent)', fontSize: '12px', fontWeight: '700', letterSpacing: '1px' } }, 'UNIVERSAL BINARY RUNNER'),
        h('h1', { style: { fontSize: '28px', fontWeight: '800', margin: '4px 0 8px 0' } }, '.EXE & Multi-Format File Execution Hub'),
        h('p', { style: { color: 'var(--muted)', fontSize: '14px' } }, 'JavaScript runs here for real, in a throwaway worker. Native binaries need an emulator runtime and are reported as not run instead of pretending to execute.')
      ),
      h('div', { style: { background: 'var(--panel)', border: '2px dashed var(--line)', borderRadius: '16px', padding: '40px', textAlign: 'center', marginBottom: '24px' } },
        h('div', { style: { fontSize: '48px', marginBottom: '12px' } }, '📦'),
        h('h3', { style: { fontSize: '18px', fontWeight: '700', marginBottom: '8px' } }, 'Drag and drop any file here'),
        h('p', { style: { color: 'var(--muted)', fontSize: '13px', marginBottom: '16px' } }, 'Runs .js / .mjs · identifies .exe, .zip, .iso, .rom and scripts without pretending to execute them'),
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
              }, SCRIPT_EXT.test(item.extension) ? '▶ Run script' : '▶ Check this file')
            );
          })
        )
      ) : null,
      activeFile ? h('div', { style: { background: '#0d1117', border: '1px solid var(--line)', borderRadius: '12px', padding: '20px', color: '#e6edf3', fontFamily: 'monospace' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid #30363d', paddingBottom: '8px' } },
          h('b', null, 'Console — ' + activeFile.name),
          h('span', { style: { color: running ? '#3ac78c' : '#8b949e', fontSize: '12px' } }, running ? 'Running…' : 'Idle')
        ),
        h('div', { style: { background: '#010409', padding: '16px', borderRadius: '8px', minHeight: '120px', fontSize: '13px', whiteSpace: 'pre-wrap' } },
          output.length ? output.join('\n') : 'No output.'
        ),
        h('p', { style: { margin: '12px 0 0 0', fontSize: '12px', color: '#8b949e' } },
          'Windows programs: ',
          h('a', { href: 'win32.html', target: '_blank', rel: 'noopener', style: { color: 'var(--accent)' } }, 'open the Windows runtime'),
          ' (needs a BoxedWine build in win32/).'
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
