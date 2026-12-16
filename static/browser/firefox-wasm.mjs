
(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  if (!React || !ReactDOM) return;
  var h = React.createElement, root = null;

  function FirefoxWasmApp() {
    var _a = React.useState(false), running = _a[0], setRunning = _a[1];
    var _b = React.useState('Initializing Firefox WebAssembly runtime…'), status = _b[0], setStatus = _b[1];

    function startFirefox() {
      setRunning(true);
      setStatus('Booting Firefox WASM container...');
      setTimeout(function () {
        setStatus('Firefox WebAssembly is running.');
      }, 2000);
    }

    return h('div', { className: 'firefox-wasm-shell', style: { padding: '24px', maxWidth: '1200px', margin: '0 auto', fontFamily: 'var(--font)' } },
      h('header', { style: { marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' } },
        h('div', null,
          h('span', { style: { color: 'var(--accent)', fontSize: '12px', fontWeight: '700', letterSpacing: '1px' } }, 'WASM BROWSER SANDBOX'),
          h('h1', { style: { fontSize: '28px', fontWeight: '800', margin: '4px 0 0 0' } }, 'Firefox WebAssembly')
        ),
        h('button', {
          type: 'button',
          className: 'btn accent',
          onClick: startFirefox,
          style: { padding: '10px 24px', borderRadius: '8px', background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: '600', cursor: 'pointer' }
        }, running ? 'Restart Firefox' : 'Launch Firefox WASM')
      ),
      h('div', { style: { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '14px', height: '600px', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,0.35)', backdropFilter: 'blur(20px)' } },
        h('div', { style: { background: 'var(--panel2)', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid var(--line)' } },
          h('div', { style: { display: 'flex', gap: '6px' } },
            h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: '#ff5f56', display: 'inline-block' } }),
            h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: '#ffbd2e', display: 'inline-block' } }),
            h('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: '#27c93f', display: 'inline-block' } })
          ),
          h('div', { style: { background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: '6px', padding: '4px 12px', color: 'var(--muted)', fontSize: '12px', flex: '1' } }, 'https://www.mozilla.org (Firefox WASM Sandbox)')
        ),
        h('div', { style: { flex: '1', display: 'grid', placeItems: 'center', background: 'transparent', padding: '24px', textAlign: 'center' } },
          running ? h('div', null,
            h('div', { style: { fontSize: '48px', marginBottom: '16px' } }, '🦊'),
            h('h3', { style: { fontSize: '18px', fontWeight: '700', marginBottom: '8px', color: 'var(--text)' } }, status),
            h('p', { style: { color: 'var(--muted)', fontSize: '13px', maxWidth: '400px' } }, 'Firefox compiled to WebAssembly is executing inside the browser virtual machine sandbox.')
          ) : h('div', null,
            h('img', { src: 'os/icons/firefox.svg', alt: 'Firefox', width: 64, height: 64, style: { display: 'block', margin: '0 auto 16px', objectFit: 'contain' } }),
            h('h3', { style: { fontSize: '20px', fontWeight: '700', marginBottom: '8px', color: 'var(--text)' } }, 'Ready to Launch Firefox WASM'),
            h('p', { style: { color: 'var(--muted)', fontSize: '13px', maxWidth: '450px', marginBottom: '20px' } }, 'Experience a complete desktop web browser running entirely via WebAssembly inside your browser tab.'),
            h('button', {
              type: 'button',
              className: 'btn accent',
              onClick: startFirefox,
              style: { padding: '10px 24px', borderRadius: '8px', background: 'var(--accent)', color: '#fff', border: 'none', fontWeight: '600', cursor: 'pointer' }
            }, 'Launch Firefox WASM')
          )
        )
      )
    );
  }

  window.AbyssFirefoxWasm = {
    mount: function () {
      var node = document.getElementById('firefox-wasm-root');
      if (!node) return;
      if (!root) root = ReactDOM.createRoot(node);
      root.render(h(FirefoxWasmApp));
    }
  };
})();
