/* Full-screen cloud desktop view with multiplayer support.
 *
 * Primary path: the platform console (HTTPS + WebSocket) streams the guest
 * desktop straight into the browser, so the visitor gets the real machine.
 *
 * Fallback path: the bundled v86 emulator boots a real Linux inside the tab, so
 * a visitor always gets a working full-screen machine even while the remote
 * VM is asleep (the free tier auto-stops after a few idle minutes).
 *
 * Multiplayer: Shared cursors, control arbitration, text/voice chat via
 * WebSocket signaling and WebRTC mesh.
 */
(function () {
  'use strict';

  // Route /api/* calls through the remote backend in standalone mode (null
  // origin) so the VM console works from file://, data: and about:blank.
  var apiFetch = function (path, opts) {
    var E = window.AbyssEnv;
    return E && E.net && E.net.fetch ? E.net.fetch(path, opts) : fetch(path, opts);
  };

  var VIEW_ID = 'v-vm';
  var CONNECT_TIMEOUT_MS = 12000;
  var GRACE_MS = 1500;
  /* The local desktop takes about a minute to boot, so it starts while the
     console is still connecting instead of after it gives up. A visitor then
     waits for the boot alone rather than for the boot plus the timeout. */
  var WARMUP_MS = 3000;

  var view = null;
  var frame = null;
  var localWrap = null;
  var localHost = null;
  var overlay = null;
  var statusEl = null;
  var timer = null;
  var warmupTimer = null;
  var local = null;
  var localWarming = false;
  var localReady = false;
  var localShown = false;
  var active = false;
  var generation = 0;

  // Multiplayer
  var multiplayerClient = null;
  var cursorOverlay = null;
  var chat = null;
  var currentRoomId = null;

  function el(id) { return document.getElementById(id); }

  function setStatus(text, state) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.state = state || '';
  }

  function overlayTitle(title, detail, tone) {
    if (!overlay) return;
    overlay.hidden = false;
    overlay.dataset.tone = tone || 'loading';
    var t = overlay.querySelector('.vm-overlay-title');
    var d = overlay.querySelector('.vm-overlay-detail');
    if (t) t.textContent = title;
    if (d) d.textContent = detail || '';
  }

  function hideOverlay() { if (overlay) overlay.hidden = true; }

  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function clearWarmup() {
    if (warmupTimer) { clearTimeout(warmupTimer); warmupTimer = null; }
  }

  /* ---------- fallback: in-browser Linux ---------- */

  /* Reveal the local machine. Used both for a chosen fallback and for the
     warm-up boot that was already running behind the connecting frame. */
  function showLocal(message) {
    localShown = true;
    if (frame) frame.hidden = true;
    if (localWrap) localWrap.hidden = false;
    overlayTitle('Booting an in-browser Linux', message || 'The remote machine is not reachable, so a local Linux is starting instead.', 'loading');
  }

  function startLocal(message, silent) {
    if (!localHost) return;
    if (!local) {
      local = window.SlipstreamInBrowserVM;
      if (!local) {
        overlayTitle('The desktop is unavailable', message || 'The in-browser Linux runtime did not load.', 'error');
        return;
      }
    }
    if (!silent) {
      showLocal(message);
      // A silent warm-up may have finished while the remote console was still
      // connecting, in which case there is nothing left to wait for.
      if (localReady) hideOverlay();
    }
    // A warm-up boot may already be running; show it rather than starting over.
    if (localWarming) return;
    localWarming = true;
    localReady = false;
    local.boot(localHost, function (text, state) {
      setStatus(text, state);
      if (state === 'ready') localReady = true;
      if (state === 'error') {
        // Allow a later retry instead of staying stuck on a failed boot.
        localWarming = false;
        localReady = false;
      }
      if (localShown && (state === 'ready' || state === 'error')) hideOverlay();
    });
  }

  function stopLocal() {
    localWarming = false;
    localReady = false;
    localShown = false;
    if (local && local.destroy) local.destroy();
  }

  /* ---------- primary path: platform console ---------- */

  function startRemote(url) {
    if (!frame) return;
    frame.hidden = false;
    if (localWrap) localWrap.hidden = true;
    overlayTitle('Connecting to the cloud desktop', 'Opening the remote machine over a secure WebSocket.', 'loading');
    setStatus('Connecting…', 'loading');

    var token = ++generation;

    frame.onload = function () {
      if (token !== generation) return;
      clearTimer();
      clearWarmup();
      // The real desktop arrived, so the warm-up machine is no longer needed.
      stopLocal();
      setTimeout(function () {
        if (token !== generation) return;
        hideOverlay();
        setStatus('Cloud desktop connected', 'ready');
      }, GRACE_MS);
    };

    frame.onerror = function () {
      if (token !== generation) return;
      startLocal('The remote console could not be loaded.');
    };

    clearTimer();
    timer = setTimeout(function () {
      if (token !== generation) return;
      startLocal('The remote machine did not answer in time.');
    }, CONNECT_TIMEOUT_MS);

    frame.src = url;
  }

  /* The VM API is authenticated. Visitors browsing through the sign-in proxy
     already carry a session cookie; visitors signed in with a Abyss
     account send their Supabase access token. */
  async function authHeaders() {
    var headers = { accept: 'application/json' };
    try {
      var client = window.UBG_SUPABASE;
      if (client && client.auth && typeof client.auth.getSession === 'function') {
        var result = await client.auth.getSession();
        var session = result && result.data ? result.data.session : null;
        if (session && session.access_token) headers.Authorization = 'Bearer ' + session.access_token;
      }
    } catch (error) {
      /* Fall back to the cookie session. */
    }
    return headers;
  }

  async function connect() {
    if (!view) return;
    var token = ++generation;
    clearTimer();
    clearWarmup();
    stopLocal();
    setStatus('Waking the cloud desktop…', 'loading');
    overlayTitle('Waking the cloud desktop', 'Starting the remote machine if it is idle.', 'loading');

    // Boot the in-browser machine in the background while the remote console is
    // still negotiating. If the cloud desktop answers first the warm-up is torn
    // down unused; if it does not, the fallback is already most of the way up.
    clearWarmup();
    warmupTimer = setTimeout(function () {
      if (token !== generation) return;
      startLocal('The remote machine is still starting, so a local Linux is booting meanwhile.', true);
    }, WARMUP_MS);

    try {
      var res = await apiFetch('/api/vms/desktop', {
        headers: await authHeaders(),
        credentials: 'same-origin',
      });
      var data = null;
      try { data = await res.json(); } catch (error) { data = null; }
      if (token !== generation) return;
      if (!res.ok) throw new Error((data && data.error) || 'The cloud desktop is unavailable.');
      if (!data || !data.consoleUrl) throw new Error('No remote console is configured for this machine.');
      currentVmData = data;
      startRemote(data.consoleUrl);
    } catch (error) {
      if (token !== generation) return;
      startLocal(error.message || 'The cloud desktop is unavailable.');
    }
  }

  /* ---------- Multiplayer ---------- */

  var currentVmData = null;

  function getRoomId() {
    // Room ID is based on the VM ID from the URL hash or API
    // Format: #vm/:vmId or from the connected VM data
    var hash = location.hash.slice(1);
    var parts = hash.split('/');
    if (parts[0] === 'vm' && parts[1]) {
      return 'vm-' + parts[1];
    }
    // Fallback: try to get from the VM data
    if (currentVmData && currentVmData.id) {
      return 'vm-' + currentVmData.id;
    }
    return 'vm-default';
  }

  function initMultiplayer(roomId) {
    if (multiplayerClient) {
      multiplayerClient.destroy();
    }
    if (cursorOverlay) {
      cursorOverlay.destroy();
      cursorOverlay = null;
    }
    if (chat) {
      chat.destroy();
      chat = null;
    }

    currentRoomId = roomId;

    // Dynamic import to ensure modules are loaded
    if (!window.MultiplayerClient || !window.VMMultiplayerOverlay || !window.MultiplayerChat) {
      console.warn('Multiplayer modules not loaded yet');
      return;
    }

    multiplayerClient = new window.MultiplayerClient(roomId);
    multiplayerClient.connect().catch(function (err) {
      console.error('Multiplayer connection failed:', err);
    });

    // Initialize cursor overlay
    var viewport = frame || localWrap;
    var container = view.querySelector('.vm-stage');
    if (viewport && container) {
      cursorOverlay = new window.VMMultiplayerOverlay({
        multiplayerClient: multiplayerClient,
        viewport: viewport,
        container: container,
      });
      cursorOverlay.init();
    }

    // Initialize chat sidebar
    chat = new window.MultiplayerChat({
      multiplayerClient: multiplayerClient,
      container: document.body,
    });
    chat.init();
  }

  function cleanupMultiplayer() {
    // Never let a missing teardown method throw: callers rely on this
    // returning so they can unlock body scrolling when leaving the view.
    if (cursorOverlay) {
      try { if (typeof cursorOverlay.destroy === 'function') cursorOverlay.destroy(); } catch (e) {}
      cursorOverlay = null;
    }
    if (chat) {
      try { if (typeof chat.destroy === 'function') chat.destroy(); } catch (e) {}
      chat = null;
    }
    if (multiplayerClient) {
      try {
        if (typeof multiplayerClient.destroy === 'function') multiplayerClient.destroy();
        else if (typeof multiplayerClient.disconnect === 'function') multiplayerClient.disconnect();
      } catch (e) {}
      multiplayerClient = null;
    }
    currentRoomId = null;
  }

  /* ---------- lifecycle ---------- */

  function onNavigate(event) {
    var id = event && event.detail ? event.detail.view : '';
    if (id === VIEW_ID) {
      if (!active) {
        active = true;
        document.body.classList.add('vm-desktop-active');
        connect();

        // Initialize multiplayer after connection
        var roomId = getRoomId();
        if (roomId && window.MultiplayerClient) {
          // Small delay to ensure DOM is ready
          setTimeout(function () { initMultiplayer(roomId); }, 100);
        }
      }
    } else if (active) {
      active = false;
      generation++;
      // Unlock page scrolling first so a teardown failure cannot trap the
      // visitor on a page that refuses to scroll.
      document.body.classList.remove('vm-desktop-active');
      clearTimer();
      clearWarmup();
      stopLocal();
      cleanupMultiplayer();
      currentVmData = null;
      if (frame) { frame.onload = null; frame.onerror = null; frame.removeAttribute('src'); }
      hideOverlay();
    }
  }

  /* The control bar fades out so the desktop stays unobstructed, and returns
     as soon as the visitor moves the pointer. */
  function bindBar() {
    var bar = el('vm-desktop-bar');
    if (!bar) return;
    var idleTimer = null;
    function wake() {
      bar.dataset.idle = 'false';
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () { bar.dataset.idle = 'true'; }, 3500);
    }
    window.addEventListener('mousemove', wake, { passive: true });
    window.addEventListener('touchstart', wake, { passive: true });
    window.addEventListener('keydown', wake, { passive: true });
    wake();
  }

  function bind() {
    view = el(VIEW_ID);
    if (!view) return;
    frame = el('vm-desktop-frame');
    localWrap = el('vm-desktop-local');
    localHost = el('screen_container');
    overlay = el('vm-desktop-overlay');
    statusEl = el('vm-status');

    var retry = el('vm-desktop-retry');
    if (retry) retry.addEventListener('click', function () { connect(); });
    ['vm-desktop-local-btn', 'vm-desktop-local-btn-2'].forEach(function (id) {
      var useLocal = el(id);
      if (useLocal) useLocal.addEventListener('click', function () { startLocal('You chose the in-browser Linux.'); });
    });
    var exit = el('vm-desktop-exit');
    if (exit) exit.addEventListener('click', function () {
      // Explicit cleanup when exiting via button
      if (active) {
        active = false;
        generation++;
        clearTimer();
        clearWarmup();
        stopLocal();
        cleanupMultiplayer();
        currentVmData = null;
        if (frame) { frame.onload = null; frame.onerror = null; frame.removeAttribute('src'); }
        document.body.classList.remove('vm-desktop-active');
        hideOverlay();
      }
      location.hash = 'home';
    });

    bindBar();

    window.addEventListener('slipstreamnavigate', onNavigate);
    window.addEventListener('pagehide', function () { generation++; clearTimer(); stopLocal(); cleanupMultiplayer(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();