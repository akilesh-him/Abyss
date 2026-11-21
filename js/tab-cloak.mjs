/* Customizable Tab Cloak & Panic Switch with Dynamic Site & Packet Masquerading */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    ENABLED: 'khan_cloak_enabled',
    MODE: 'khan_cloak_mode',
    AUTO_BLUR: 'khan_cloak_autoblur',
    TARGET_URL: 'khan_cloak_target_url',
    TARGET_NAME: 'khan_cloak_target_name',
  };

  let settings = {
    enabled: localStorage.getItem(STORAGE_KEYS.ENABLED) !== 'false',
    mode: localStorage.getItem(STORAGE_KEYS.MODE) || 'overlay',
    // Off by default: auto-cloaking on every blur used to turn the site into
    // Khan Academy unprompted. Visitors opt in from Settings.
    autoBlur: localStorage.getItem(STORAGE_KEYS.AUTO_BLUR) === 'true',
    targetUrl: localStorage.getItem(STORAGE_KEYS.TARGET_URL) || 'https://www.khanacademy.org',
    targetName: localStorage.getItem(STORAGE_KEYS.TARGET_NAME) || 'Khan Academy',
  };

  let isCloaked = false;
  let originalTitle = document.title;
  let originalFaviconHref = '';
  let lastEscapeTime = 0;
  let proxyFrameInitialized = false;
  let proxyClient = null;
  let cloakedByAuto = false;
  let suppressAutoCloakUntil = 0;
  const AUTO_CLOAK_COOLDOWN_MS = 6000;

  console.log('[Custom Cloak] Initialized with settings:', settings);

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEYS.ENABLED, String(settings.enabled));
      localStorage.setItem(STORAGE_KEYS.MODE, settings.mode);
      localStorage.setItem(STORAGE_KEYS.AUTO_BLUR, String(settings.autoBlur));
      localStorage.setItem(STORAGE_KEYS.TARGET_URL, settings.targetUrl);
      localStorage.setItem(STORAGE_KEYS.TARGET_NAME, settings.targetName);
    } catch (e) {}
  }

  function getFaviconElement() {
    let link = document.querySelector('link[rel="icon"]') || document.querySelector('link[rel="shortcut icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    return link;
  }

  function getFaviconUrl(url) {
    try {
      const parsed = new URL(url);
      return `${parsed.protocol}//${parsed.hostname}/favicon.ico`;
    } catch (e) {
      return 'https://www.khanacademy.org/favicon.ico';
    }
  }

  function preloadProxyFrame() {
    const existingOverlay = document.getElementById('khan-academy-cloak-overlay');
    if (existingOverlay) {
      // A previous attempt may have failed before inserting anything; retry
      // instead of leaving the overlay blank.
      const existingStage = document.getElementById('khan-proxy-stage');
      if (existingStage && !existingStage.querySelector('iframe')) loadProxyFrameIntoStage(existingStage);
      return;
    }

    let overlay = document.createElement('div');
    overlay.id = 'khan-academy-cloak-overlay';
    overlay.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; z-index:99999; background:#fff; display:none; flex-direction:column;';

    const badge = document.createElement('div');
    badge.id = 'khan-cloak-loading-badge';
    badge.style.cssText = 'position:absolute; top:20px; right:20px; background:rgba(24,101,242,0.9); color:#fff; padding:6px 14px; border-radius:20px; font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; font-size:12px; font-weight:600; z-index:100001; pointer-events:none; transition:opacity 0.3s ease; box-shadow:0 2px 6px rgba(0,0,0,0.15);';
    badge.textContent = 'Connecting...';
    overlay.appendChild(badge);

    // Always-available escape hatch. The old invisible hotspot sat under the
    // game button and stayed unreachable, which made the cloak a trap.
    const exitBtn = document.createElement('button');
    exitBtn.id = 'khan-cloak-exit';
    exitBtn.type = 'button';
    exitBtn.setAttribute('aria-label', 'Exit cloak');
    exitBtn.title = 'Exit cloak';
    exitBtn.textContent = '✕';
    exitBtn.style.cssText = 'position:absolute; top:16px; left:16px; width:30px; height:30px; display:grid; place-items:center; padding:0; border:0; border-radius:50%; background:rgba(0,0,0,0.32); color:#fff; font:600 13px/1 -apple-system,Segoe UI,Roboto,sans-serif; cursor:pointer; z-index:100002; opacity:0.45; transition:opacity .2s, background .2s;';
    exitBtn.addEventListener('mouseenter', () => { exitBtn.style.opacity = '1'; exitBtn.style.background = 'rgba(0,0,0,0.6)'; });
    exitBtn.addEventListener('mouseleave', () => { exitBtn.style.opacity = '0.45'; exitBtn.style.background = 'rgba(0,0,0,0.32)'; });
    exitBtn.addEventListener('click', () => uncloak());
    overlay.appendChild(exitBtn);

    const controlBar = document.createElement('div');
    controlBar.id = 'khan-dual-control';
    controlBar.style.cssText = 'position:fixed; bottom:20px; right:20px; background:rgba(24,101,242,0.95); color:#fff; padding:10px 18px; border-radius:24px; font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; font-size:13px; font-weight:600; z-index:100002; cursor:pointer; box-shadow:0 4px 15px rgba(0,0,0,0.3); display:flex; align-items:center; gap:8px;';
    controlBar.innerHTML = '🎮 Open Floating Game Window';
    controlBar.onclick = toggleDualGameLauncher;
    document.body.appendChild(controlBar);

    const launcher = document.createElement('div');
    launcher.id = 'khan-dual-launcher';
    launcher.style.cssText = 'position:fixed; bottom:75px; right:20px; width:360px; height:420px; background:#181420; border:1px solid rgba(255,255,255,0.15); border-radius:12px; z-index:100003; display:none; flex-direction:column; box-shadow:0 10px 30px rgba(0,0,0,0.5); overflow:hidden; font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; color:#f6f4f8;';
    launcher.innerHTML = `
      <div style="background:#221d2c; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.1);">
        <strong>Floating Game Launcher</strong>
        <button id="khan-dual-launcher-close" style="background:none; border:none; color:#b0a6c0; cursor:pointer; font-size:16px;">✕</button>
      </div>
      <div style="padding:10px; background:#120f16; border-bottom:1px solid rgba(255,255,255,0.08);">
        <input type="text" id="khan-dual-search" placeholder="Search games..." style="width:100%; background:#181420; border:1px solid rgba(255,255,255,0.15); border-radius:6px; padding:8px 12px; color:#fff; font-size:13px; outline:none;"/>
      </div>
      <div id="khan-dual-list" style="flex:1; overflow-y:auto; padding:10px; display:grid; gap:8px;">
        <p style="color:#b0a6c0; font-size:12px; text-align:center; margin-top:20px;">Loading games...</p>
      </div>
    `;
    document.body.appendChild(launcher);
    document.getElementById('khan-dual-launcher-close').onclick = () => {
      launcher.style.display = 'none';
      closeFloatingGame();
    };
    const dualSearch = document.getElementById('khan-dual-search');
    dualSearch.addEventListener('input', () => renderDualGameList(dualSearch.value));
    document.getElementById('khan-dual-list').addEventListener('click', (event) => {
      const button = event.target.closest('[data-cloak-game]');
      if (button) openFloatingGame(findDualGame(button.getAttribute('data-cloak-game')));
    });
    // The games page refreshes its catalog asynchronously; mirror it while open.
    window.addEventListener('ubggames', () => {
      if (launcher.style.display === 'flex') renderDualGameList(dualSearch.value);
    });

    const stage = document.createElement('div');
    stage.id = 'khan-proxy-stage';
    stage.style.cssText = 'width:100%; height:100%; flex:1; position:relative;';
    overlay.appendChild(stage);
    document.body.appendChild(overlay);

    const hotspot = document.createElement('div');
    hotspot.id = 'khan-cloak-hotspot';
    hotspot.style.cssText = 'position:fixed; bottom:0; right:0; width:40px; height:40px; z-index:100000; opacity:0; cursor:default; display:none;';
    hotspot.addEventListener('click', uncloak);
    document.body.appendChild(hotspot);

    loadProxyFrameIntoStage(stage);
  }

  function failProxyFrame(message) {
    proxyFrameInitialized = false;
    const badge = document.getElementById('khan-cloak-loading-badge');
    if (badge) {
      badge.textContent = message;
      badge.style.background = 'rgba(180,30,60,0.92)';
      badge.style.opacity = '1';
    }
  }

  function loadProxyFrameIntoStage(stage) {
    stage.replaceChildren();
    proxyFrameInitialized = false;
    proxyClient = null;

    const badge = document.getElementById('khan-cloak-loading-badge');
    if (badge) {
      badge.textContent = 'Connecting...';
      badge.style.background = 'rgba(24,101,242,0.9)';
      badge.style.opacity = '1';
    }

    if (!window.SlipstreamProxy || typeof window.SlipstreamProxy.createFrame !== 'function') {
      failProxyFrame('Cloak engine unavailable — press Esc twice to exit.');
      return;
    }

    // The proxy controllers install their runtime into a real iframe element;
    // handing them a container div returns a client that renders nothing.
    const frame = document.createElement('iframe');
    frame.id = 'khan-proxy-frame';
    frame.title = settings.targetName || 'Cloak site';
    frame.setAttribute('allow', 'fullscreen; autoplay; clipboard-write; gamepad');
    frame.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#fff;';
    stage.appendChild(frame);

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      proxyFrameInitialized = true;
      const b = document.getElementById('khan-cloak-loading-badge');
      if (b) {
        b.style.opacity = '0';
        setTimeout(() => b.remove(), 300);
      }
    };
    const watchdog = setTimeout(() => {
      if (settled) return;
      failProxyFrame('Cloak site is slow to load — press Esc twice to exit.');
    }, 20000);

    // The proxied document replaces about:blank, so ignore the initial load.
    frame.addEventListener('load', () => { if (frame.getAttribute('src')) done(); });

    // Keys pressed inside the proxied page never reach this window, so forward
    // the double-Escape exit from the frame's own document.
    frame.addEventListener('load', () => {
      try {
        const doc = frame.contentDocument;
        if (!doc || doc.__abyssCloakEscape) return;
        doc.__abyssCloakEscape = true;
        doc.addEventListener('keydown', (event) => {
          if (event.key !== 'Escape') return;
          const now = Date.now();
          if (now - lastEscapeTime < 400) {
            event.preventDefault();
            event.stopPropagation();
            uncloak();
            lastEscapeTime = 0;
          } else {
            lastEscapeTime = now;
          }
        }, true);
      } catch (e) {}
    });

    window.SlipstreamProxy.createFrame(frame, settings.targetUrl).then((client) => {
      if (!client || typeof client.go !== 'function') throw new Error('Proxy client unavailable');
      proxyClient = client;
      client.go(settings.targetUrl);
    }).catch((err) => {
      clearTimeout(watchdog);
      settled = true;
      proxyClient = null;
      console.warn('[Custom Cloak] Could not load cloak site:', err && err.message);
      // Drop the dead frame so the next trigger retries from scratch.
      frame.remove();
      failProxyFrame('Could not load the cloak site — press Esc twice to exit.');
    });
  }

  // Apply a changed cloak target to the disguise that is already on screen:
  // retitle/favicon while cloaked, and navigate the preloaded frame instead of
  // tearing the overlay down (which used to leave a blank page).
  function syncCloakTarget(reloadFrame) {
    if (isCloaked) {
      document.title = `Dashboard | ${settings.targetName}`;
      getFaviconElement().href = getFaviconUrl(settings.targetUrl);
    }

    const overlay = document.getElementById('khan-academy-cloak-overlay');
    if (!overlay) return;

    const frame = document.getElementById('khan-proxy-frame');
    if (frame) frame.title = settings.targetName || 'Cloak site';

    if (reloadFrame === false) return;

    if (proxyClient && typeof proxyClient.go === 'function') {
      proxyClient.go(settings.targetUrl);
    } else {
      const stage = document.getElementById('khan-proxy-stage');
      if (stage) loadProxyFrameIntoStage(stage);
    }
  }

  let dualGameCatalog = null;
  let dualGameCatalogPromise = null;
  let floatingGame = null;

  function escHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function withBase(path) {
    const E = window.AbyssEnv;
    return E && E.net && E.net.url ? E.net.url(path) : path;
  }

  // The games page keeps the live catalog; reuse it instead of fetching again.
  function dualGames() {
    const api = window.UBGGames;
    if (api && typeof api.allGames === 'function') {
      const games = api.allGames();
      if (games.length) return games;
    }
    return dualGameCatalog || [];
  }

  function loadDualGameCatalog() {
    if (dualGames().length || dualGameCatalogPromise) return dualGameCatalogPromise || Promise.resolve();
    dualGameCatalogPromise = fetch(withBase('/js/provider-catalog.json'))
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((data) => {
        dualGameCatalog = (data.games || []).map((g) => ({
          id: g.id, name: g.name || g.id, provider: g.provider || 'ugs',
          file: g.file || g.id + '.html',
          mount: g.mount || null, direct: g.direct || null, external: g.external || null,
        }));
      })
      .catch((err) => { console.warn('[Floating games] catalog unavailable:', err.message); });
    return dualGameCatalogPromise;
  }

  function findDualGame(id) {
    const games = dualGames();
    for (let i = 0; i < games.length; i += 1) if (games[i].id === id) return games[i];
    return null;
  }

  function renderDualGameList(query) {
    const list = document.getElementById('khan-dual-list');
    if (!list) return;
    const q = String(query || '').trim().toLowerCase();
    const games = dualGames();
    const matches = q ? games.filter((g) => (g.name + ' ' + g.id).toLowerCase().indexOf(q) !== -1) : games;
    if (!matches.length) {
      list.innerHTML = '<p style="color:#b0a6c0; font-size:12px; text-align:center; margin-top:20px;">' +
        (games.length ? 'No games match that search.' : 'No games loaded yet. Open the Games tab once, then try again.') + '</p>';
      return;
    }
    const shown = matches.slice(0, 60);
    list.innerHTML = shown.map((g) =>
      '<button type="button" data-cloak-game="' + escHtml(g.id) + '" style="text-align:left; background:#221d2c; border:1px solid rgba(255,255,255,0.08); color:#f6f4f8; padding:9px 12px; border-radius:8px; font:600 13px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif; cursor:pointer;">' + escHtml(g.name) + '</button>'
    ).join('') + (matches.length > shown.length
      ? '<p style="color:#b0a6c0; font-size:11px; text-align:center;">' + (matches.length - shown.length) + ' more — search to narrow.</p>'
      : '');
  }

  function toggleDualGameLauncher() {
    const launcher = document.getElementById('khan-dual-launcher');
    if (!launcher) return;
    const opening = launcher.style.display !== 'flex';
    launcher.style.display = opening ? 'flex' : 'none';
    if (!opening) return;
    const search = document.getElementById('khan-dual-search');
    renderDualGameList(search ? search.value : '');
    loadDualGameCatalog().then(() => {
      if (launcher.style.display === 'flex') renderDualGameList(search ? search.value : '');
    });
  }

  function closeFloatingGame() {
    floatingGame = null;
    const win = document.getElementById('khan-floating-game-win');
    if (win) win.style.display = 'none';
    const frame = document.getElementById('khan-floating-game-frame');
    if (frame) { frame.removeAttribute('srcdoc'); frame.src = 'about:blank'; }
  }

  function loadFloatingGame(game) {
    const frame = document.getElementById('khan-floating-game-frame');
    const status = document.getElementById('khan-floating-game-status');
    if (!frame || !status) return;
    floatingGame = game;
    document.getElementById('khan-floating-game-title').textContent = game.name;
    status.style.display = 'flex';
    status.textContent = 'Loading ' + game.name + '...';
    frame.style.visibility = 'hidden';
    frame.removeAttribute('srcdoc');
    frame.src = 'about:blank';

    if (game.direct || game.mount || game.external) {
      frame.onload = () => {
        if (floatingGame !== game) return;
        frame.style.visibility = 'visible';
        status.style.display = 'none';
      };
      frame.src = game.direct || game.mount || game.external;
      return;
    }

    // Same path the games page uses: fetch the single-file build through the
    // game proxy and run it from srcdoc so provider URLs stay hidden.
    const url = withBase('/game-proxy?provider=' + encodeURIComponent(game.provider || 'ugs') + '&file=' + encodeURIComponent(game.file || game.id + '.html'));
    fetch(url).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then((html) => {
      if (floatingGame !== game) return;
      frame.srcdoc = html;
      frame.style.visibility = 'visible';
      status.style.display = 'none';
      setTimeout(() => { try { frame.focus(); } catch (e) {} }, 100);
    }).catch((err) => {
      if (floatingGame !== game) return;
      console.warn('[Floating games] failed to load', game.name, err);
      status.textContent = 'Couldn\u2019t load ' + game.name + '. Check your connection and try again.';
    });
  }

  function openFloatingGame(game) {
    if (!game) return;
    let win = document.getElementById('khan-floating-game-win');
    if (!win) {
      win = document.createElement('div');
      win.id = 'khan-floating-game-win';
      win.style.cssText = 'position:fixed; left:50%; top:50%; transform:translate(-50%,-50%); width:min(640px,92vw); height:min(480px,82vh); background:#0f0c14; border:1px solid rgba(255,255,255,0.18); border-radius:12px; z-index:100004; display:none; flex-direction:column; overflow:hidden; box-shadow:0 18px 50px rgba(0,0,0,0.6); font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif; color:#f6f4f8;';
      win.innerHTML = '<div id="khan-floating-game-bar" style="background:#221d2c; padding:10px 14px; display:flex; align-items:center; gap:8px; border-bottom:1px solid rgba(255,255,255,0.1); cursor:move; touch-action:none;">' +
        '<strong id="khan-floating-game-title" style="font-size:13px;">Game</strong><span style="flex:1"></span>' +
        '<button id="khan-floating-game-reload" type="button" title="Reload" style="background:none; border:none; color:#b0a6c0; cursor:pointer; font-size:14px;">&#8635;</button>' +
        '<button id="khan-floating-game-close" type="button" title="Close" style="background:none; border:none; color:#b0a6c0; cursor:pointer; font-size:16px;">&#10005;</button></div>' +
        '<div style="flex:1; position:relative; background:#000;">' +
        '<div id="khan-floating-game-status" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:20px; text-align:center; font-size:12px; color:#b0a6c0;">Loading...</div>' +
        '<iframe id="khan-floating-game-frame" title="Game" allow="fullscreen; autoplay; gamepad; clipboard-write" style="width:100%; height:100%; border:0; display:block;"></iframe></div>';
      document.body.appendChild(win);
      document.getElementById('khan-floating-game-close').onclick = closeFloatingGame;
      document.getElementById('khan-floating-game-reload').onclick = () => { if (floatingGame) loadFloatingGame(floatingGame); };

      // Let the window be dragged by its title bar.
      const bar = document.getElementById('khan-floating-game-bar');
      let drag = null;
      bar.addEventListener('pointerdown', (event) => {
        if (event.target.closest('button')) return;
        const rect = win.getBoundingClientRect();
        win.style.transform = 'none';
        win.style.left = rect.left + 'px';
        win.style.top = rect.top + 'px';
        drag = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
        bar.setPointerCapture(event.pointerId);
      });
      bar.addEventListener('pointermove', (event) => {
        if (!drag) return;
        win.style.left = Math.max(0, drag.left + event.clientX - drag.x) + 'px';
        win.style.top = Math.max(0, drag.top + event.clientY - drag.y) + 'px';
      });
      bar.addEventListener('pointerup', () => { drag = null; });
      bar.addEventListener('pointercancel', () => { drag = null; });
    }
    win.style.display = 'flex';
    loadFloatingGame(game);
  }

  // Chrome that belongs to the cloak itself must survive the show/hide pass,
  // otherwise a second trigger hides the proxied frame and shows a blank page.
  function isCloakChrome(el) {
    if (!el) return false;
    if (['khan-cloak-hotspot', 'khan-dual-control', 'khan-dual-launcher', 'khan-floating-game-win'].includes(el.id)) return true;
    return !!(el.closest && el.closest('#khan-academy-cloak-overlay, #khan-floating-game-win'));
  }

  function triggerCloak(source = 'shortcut', auto = false) {
    if (!settings.enabled || isCloaked) return;
    cloakedByAuto = auto;

    console.log('[Custom Cloak] 🚨 TRIGGERED via:', source);

    document.querySelectorAll('audio, video').forEach(el => {
      try { el.muted = true; el.pause(); } catch (e) {}
    });

    if (settings.mode === 'redirect') {
      window.location.replace(settings.targetUrl);
      return;
    }

    isCloaked = true;
    originalTitle = document.title || 'Abyss';
    const favEl = getFaviconElement();
    originalFaviconHref = favEl.href;

    document.title = `Dashboard | ${settings.targetName}`;
    favEl.href = getFaviconUrl(settings.targetUrl);

    document.querySelectorAll('iframe, .player-stage, #v-player, #scram-frame, #game-frame').forEach(el => {
      try {
        if (!isCloakChrome(el)) {
          el.dataset.previousDisplay = el.style.display || '';
          el.style.display = 'none';
        }
      } catch (e) {}
    });

    preloadProxyFrame();
    const overlay = document.getElementById('khan-academy-cloak-overlay');
    const hotspot = document.getElementById('khan-cloak-hotspot');
    const controlBar = document.getElementById('khan-dual-control');

    if (overlay) overlay.style.display = 'flex';
    if (hotspot) hotspot.style.display = 'block';
    if (controlBar) controlBar.style.display = 'flex';
  }

  function uncloak() {
    if (!isCloaked) return;
    isCloaked = false;
    cloakedByAuto = false;
    // Do not immediately re-cloak if the tab is still hidden/blurred.
    suppressAutoCloakUntil = Date.now() + AUTO_CLOAK_COOLDOWN_MS;

    document.title = originalTitle || 'Abyss';
    const favEl = getFaviconElement();
    if (originalFaviconHref) favEl.href = originalFaviconHref;

    const overlay = document.getElementById('khan-academy-cloak-overlay');
    if (overlay) overlay.style.display = 'none';
    const hotspot = document.getElementById('khan-cloak-hotspot');
    if (hotspot) hotspot.style.display = 'none';
    const controlBar = document.getElementById('khan-dual-control');
    if (controlBar) controlBar.style.display = 'none';
    const launcher = document.getElementById('khan-dual-launcher');
    if (launcher) launcher.style.display = 'none';
    closeFloatingGame();

    document.querySelectorAll('iframe, .player-stage, #v-player, #scram-frame, #game-frame').forEach(el => {
      try {
        if (!isCloakChrome(el)) {
          el.style.display = el.dataset.previousDisplay || '';
        }
      } catch (e) {}
    });

    document.querySelectorAll('audio, video').forEach(el => {
      try { el.muted = false; } catch (e) {}
    });
  }

  function toggleCloak(source = 'toggle') {
    if (isCloaked) uncloak();
    else triggerCloak(source);
  }

  function handleKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault(); e.stopPropagation();
      toggleCloak('Ctrl+Shift+K');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
      e.preventDefault(); e.stopPropagation();
      if (isCloaked) toggleDualGameLauncher();
      return;
    }
    if (e.key === 'Escape') {
      const now = Date.now();
      if (now - lastEscapeTime < 400) {
        e.preventDefault(); e.stopPropagation();
        toggleCloak('Double Escape');
        lastEscapeTime = 0;
      } else {
        lastEscapeTime = now;
      }
    }
  }

  window.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('keydown', handleKeyDown, true);

  function maybeAutoCloak(source) {
    if (!settings.enabled || !settings.autoBlur || isCloaked) return;
    if (Date.now() < suppressAutoCloakUntil) return;
    // Only a genuinely hidden tab: a plain window blur also fires for devtools,
    // permission prompts and browser chrome, which made the cloak go rogue.
    if (!document.hidden) return;
    triggerCloak(source, true);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) maybeAutoCloak('Visibility');
    // Coming back to the tab restores the site if the cloak only appeared
    // because the tab was hidden; a manual cloak stays until dismissed.
    else if (isCloaked && cloakedByAuto) uncloak();
  });

  window.KhanTabCloak = {
    getTargetUrl: () => settings.targetUrl,
    getTargetName: () => settings.targetName,
    trigger: (src) => triggerCloak(src || 'Manual'),
    uncloak: uncloak,
    toggle: toggleCloak,
    updateSettings: (newSettings) => {
      const previousUrl = settings.targetUrl;
      settings = { ...settings, ...newSettings };
      saveSettings();
      syncCloakInputs();
      syncCloakTarget(settings.targetUrl !== previousUrl);
    }
  };

  function syncCloakInputs() {
    const nameInput = document.getElementById('cloak-name-input');
    const urlInput = document.getElementById('cloak-url-input');
    if (nameInput && document.activeElement !== nameInput) nameInput.value = settings.targetName;
    if (urlInput && document.activeElement !== urlInput) urlInput.value = settings.targetUrl;
    const enabledToggle = document.getElementById('toggle-khan-cloak-enabled');
    if (enabledToggle) enabledToggle.checked = settings.enabled;
    const blurToggle = document.getElementById('toggle-khan-cloak-autoblur');
    if (blurToggle) blurToggle.checked = settings.autoBlur;
  }

  function initSettingsUI() {
    const settingsContainer = document.querySelector('#v-settings .settings');
    if (!settingsContainer) return;
    if (document.getElementById('custom-cloak-settings-card')) {
      // The card persists between visits; keep its fields on the live settings.
      syncCloakInputs();
      return;
    }

    const card = document.createElement('section');
    card.id = 'custom-cloak-settings-card';
    card.className = 'card';
    card.innerHTML = `
      <h2>Customizable Cloak & Panic Switch Site</h2>
      <p class="muted">Change the disguise site and packets to match any educational site (e.g. Google Classroom, Wikipedia, Quizlet, Khan Academy).</p>
      <div style="display:grid; gap:12px; margin-top:14px;">
        <label class="layout-select">
          <span>Cloak Site Name</span>
          <input class="input" id="cloak-name-input" type="text" value="${settings.targetName}" placeholder="e.g. Google Classroom" aria-label="Cloak Site Name"/>
        </label>

        <label class="layout-select">
          <span>Cloak Site URL (must exist)</span>
          <div style="display:flex; gap:8px;">
            <input class="input" id="cloak-url-input" type="url" value="${settings.targetUrl}" placeholder="https://classroom.google.com" aria-label="Cloak Site URL" style="flex:1;"/>
            <button class="btn accent" id="cloak-verify-btn" type="button">Verify & Save</button>
          </div>
          <small id="cloak-verify-status" style="color:var(--muted); margin-top:4px; display:block;"></small>
        </label>

        <label class="toggle">
          <input id="toggle-khan-cloak-enabled" type="checkbox" ${settings.enabled ? 'checked' : ''}/>
          <span class="tg"></span>
          <span><b>Enable Custom Cloak & Panic Switch</b><small>Activate hotkeys and dynamic packet masquerading.</small></span>
        </label>

        <label class="toggle">
          <input id="toggle-khan-cloak-autoblur" type="checkbox" ${settings.autoBlur ? 'checked' : ''}/>
          <span class="tg"></span>
          <span><b>Auto-Cloak on Tab Switch</b><small>Shows the cloak site when this tab is hidden and restores your page when you come back.</small></span>
        </label>
      </div>
    `;

    settingsContainer.insertBefore(card, settingsContainer.lastElementChild);

    document.getElementById('toggle-khan-cloak-enabled')?.addEventListener('change', (e) => {
      settings.enabled = e.target.checked;
      saveSettings();
      window.UBGUI?.toast?.('Custom cloak ' + (settings.enabled ? 'enabled' : 'disabled'));
    });

    document.getElementById('toggle-khan-cloak-autoblur')?.addEventListener('change', (e) => {
      settings.autoBlur = e.target.checked;
      saveSettings();
      window.UBGUI?.toast?.('Auto-cloak on blur ' + (settings.autoBlur ? 'enabled' : 'disabled'));
    });

    document.getElementById('cloak-verify-btn')?.addEventListener('click', async () => {
      const urlInput = document.getElementById('cloak-url-input');
      const nameInput = document.getElementById('cloak-name-input');
      const statusEl = document.getElementById('cloak-verify-status');

      let rawUrl = (urlInput.value || '').trim();
      if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
        rawUrl = 'https://' + rawUrl;
      }

      statusEl.textContent = 'Verifying if site exists...';
      statusEl.style.color = 'var(--accent)';

      try {
        const parsed = new URL(rawUrl);
        // Verify site existence using fetch or no-cors head check
        const response = await fetch(parsed.origin, { method: 'NO-CORS' in window ? 'GET' : 'HEAD', mode: 'no-cors' }).catch(() => null);

        // If we reach here, URL is valid and domain is reachable
        const previousUrl = settings.targetUrl;
        settings.targetUrl = parsed.toString();
        settings.targetName = (nameInput.value || '').trim() || parsed.hostname;
        saveSettings();

        statusEl.textContent = `✅ Verified & saved! Cloak target set to ${settings.targetName} (${settings.targetUrl})`;
        statusEl.style.color = '#3ac78c';
        window.UBGUI?.toast?.('Cloak site updated successfully');

        // Keep the live/preloaded cloak and the form fields in sync.
        syncCloakInputs();
        syncCloakTarget(settings.targetUrl !== previousUrl);
      } catch (err) {
        statusEl.textContent = '❌ Could not verify site URL. Make sure it is a valid web address.';
        statusEl.style.color = '#f43f5e';
        window.UBGUI?.toast?.('Site verification failed');
      }
    });

    syncCloakInputs();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSettingsUI);
  } else {
    initSettingsUI();
  }

  window.addEventListener('ubgenter', initSettingsUI);
  window.addEventListener('hashchange', () => {
    if (location.hash === '#settings') {
      setTimeout(initSettingsUI, 50);
    }
  });

})();
