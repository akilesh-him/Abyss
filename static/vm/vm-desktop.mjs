
(function () {
  'use strict';

  var apiFetch = function (path, opts) {
    var E = window.AbyssEnv;
    return E && E.net && E.net.fetch ? E.net.fetch(path, opts) : fetch(path, opts);
  };

  var VIEW_ID = 'v-vm';
  var CONNECT_TIMEOUT_MS = 12000;
  var GRACE_MS = 1500;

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

      if (localReady) hideOverlay();
    }

    if (localWarming) return;
    localWarming = true;
    localReady = false;
    local.boot(localHost, function (text, state) {
      setStatus(text, state);
      if (state === 'ready') localReady = true;
      if (state === 'error') {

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

  var currentVmData = null;

  function getRoomId() {

    var hash = location.hash.slice(1);
    var parts = hash.split('/');
    if (parts[0] === 'vm' && parts[1]) {
      return 'vm-' + parts[1];
    }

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

    if (!window.MultiplayerClient || !window.VMMultiplayerOverlay || !window.MultiplayerChat) {
      console.warn('Multiplayer modules not loaded yet');
      return;
    }

    multiplayerClient = new window.MultiplayerClient(roomId);
    multiplayerClient.connect().catch(function (err) {
      console.error('Multiplayer connection failed:', err);
    });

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

    chat = new window.MultiplayerChat({
      multiplayerClient: multiplayerClient,
      container: document.body,
    });
    chat.init();
  }

  function cleanupMultiplayer() {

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

  function onNavigate(event) {
    var id = event && event.detail ? event.detail.view : '';
    if (id === VIEW_ID) {
      if (!active) {
        active = true;
        document.body.classList.add('vm-desktop-active');
        connect();

        var roomId = getRoomId();
        if (roomId && window.MultiplayerClient) {

          setTimeout(function () { initMultiplayer(roomId); }, 100);
        }
      }
    } else if (active) {
      active = false;
      generation++;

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