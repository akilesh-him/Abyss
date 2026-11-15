/* Full-screen cloud desktop view.
 *
 * Primary path: the platform console (HTTPS + WebSocket) streams the guest
 * desktop straight into the browser, so the visitor gets the real machine.
 *
 * Fallback path: the bundled v86 emulator boots a real Linux inside the tab, so
 * a visitor always gets a working full-screen machine even while the remote
 * VM is asleep (the free tier auto-stops after a few idle minutes).
 *
 * The raw VNC port never reaches the browser: it stays bound to the loopback
 * interface on the VM and is only reachable through the platform's TLS console.
 */
(function () {
  'use strict';

  var VIEW_ID = 'v-vm';
  var CONNECT_TIMEOUT_MS = 30000;
  var GRACE_MS = 1500;

  var view = null;
  var frame = null;
  var localWrap = null;
  var localHost = null;
  var overlay = null;
  var statusEl = null;
  var timer = null;
  var local = null;
  var active = false;
  var generation = 0;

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

  /* ---------- fallback: in-browser Linux ---------- */

  function startLocal(message) {
    if (!localHost) return;
    if (!local) {
      local = window.SlipstreamInBrowserVM;
      if (!local) {
        overlayTitle('The desktop is unavailable', message || 'The in-browser Linux runtime did not load.', 'error');
        return;
      }
    }
    if (frame) frame.hidden = true;
    if (localWrap) localWrap.hidden = false;
    overlayTitle('Booting an in-browser Linux', message || 'The remote machine is not reachable, so a local Linux is starting instead.', 'loading');
    local.boot(localHost, function (text, state) {
      setStatus(text, state);
      if (state === 'ready' || state === 'error') hideOverlay();
    });
  }

  function stopLocal() {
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
      // The console document is up; give the media pipeline a moment before
      // dropping the overlay so the visitor never sees a flash of empty chrome.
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
     already carry a session cookie; visitors signed in with a Tardigrade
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
    stopLocal();
    setStatus('Waking the cloud desktop…', 'loading');
    overlayTitle('Waking the cloud desktop', 'Starting the remote machine if it is idle.', 'loading');

    try {
      var res = await fetch('/api/vms/desktop', {
        headers: await authHeaders(),
        credentials: 'same-origin',
      });
      var data = null;
      try { data = await res.json(); } catch (error) { data = null; }
      if (token !== generation) return;
      if (!res.ok) throw new Error((data && data.error) || 'The cloud desktop is unavailable.');
      if (!data || !data.consoleUrl) throw new Error('No remote console is configured for this machine.');
      startRemote(data.consoleUrl);
    } catch (error) {
      if (token !== generation) return;
      startLocal(error.message || 'The cloud desktop is unavailable.');
    }
  }

  /* ---------- lifecycle ---------- */

  function onNavigate(event) {
    var id = event && event.detail ? event.detail.view : '';
    if (id === VIEW_ID) {
      if (!active) {
        active = true;
        document.body.classList.add('vm-desktop-active');
        connect();
      }
    } else if (active) {
      active = false;
      generation++;
      clearTimer();
      stopLocal();
      if (frame) { frame.onload = null; frame.onerror = null; frame.removeAttribute('src'); }
      document.body.classList.remove('vm-desktop-active');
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
    if (exit) exit.addEventListener('click', function () { location.hash = 'home'; });

    bindBar();

    window.addEventListener('slipstreamnavigate', onNavigate);
    window.addEventListener('pagehide', function () { generation++; clearTimer(); stopLocal(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
