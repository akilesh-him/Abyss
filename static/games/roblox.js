/* Roblox section: finds experiences and launches them on roblox.com.

   Nothing here plays Roblox inside the page. Roblox ships no embeddable player
   and its client is a native app, so every card is a link to the official
   experience page, where the visitor plays on their own Roblox account. */
(function () {
  'use strict';

  var root = null;
  var own = null;
  var ownLoading = false;
  var searchLoading = false;
  var state = {
    mode: 'own',
    query: '',
    results: null,
    error: '',
    errorUnavailable: false,
    webport: null,
    vaultOpen: false,
    vaultBusy: false,
    vaultError: '',
    vaultNotice: '',
    vaultDraft: '',
    dataBusy: false,
    dataNotice: '',
  };
  var COOKIE_MARK = 'WARNING:-DO-NOT-SHARE-THIS';

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function count(value) {
    var n = Number(value) || 0;
    if (n >= 1000000) return (n / 1000000).toFixed(n >= 10000000 ? 0 : 1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'K';
    return String(n);
  }

  /* These endpoints always answer JSON. A host without the Roblox API (a static
     mirror, or Pages before functions/api/roblox shipped) answers with the
     site's own index.html instead, which used to reach the visitor as
     "Unexpected token '<', \"<!DOCTYPE\"... is not valid JSON". Read the type
     first so the panel can say what is actually wrong. */
  function readJson(response) {
    var type = String(response.headers.get('content-type') || '').toLowerCase();
    if (type.indexOf('json') === -1) {
      return response.text().catch(function () { return ''; }).then(function () {
        var error = new Error('This deployment does not run the Roblox API. Open www.roblox.com to browse experiences.');
        error.unavailable = true;
        throw error;
      });
    }
    return response.json().catch(function () {
      var error = new Error('The Roblox API sent a reply this page could not read. Try again in a moment.');
      error.unavailable = true;
      throw error;
    });
  }

  function updatedLabel(value) {
    var date = value ? new Date(value) : null;
    if (!date || isNaN(date.getTime())) return '';
    return 'Updated ' + date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  /* The webport is a separate self-hosted server; a card can only offer it for
     an experience whose place id is known. Launching goes through the portal so
     the cookie can be swapped for a one-time ticket. */
  function webportPlace(game) {
    if (!state.webport || !state.webport.url || !game || !game.placeId) return '';
    return String(game.placeId);
  }

  function card(game) {
    var initials = esc(String(game.name || '?').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase());
    var art = game.thumbnail
      ? '<img class="cover-img" src="' + esc(game.thumbnail) + '" alt="" loading="lazy" decoding="async">'
      : '';
    var meta = [];
    if (game.playing) meta.push(count(game.playing) + ' playing');
    else if (game.visibility) meta.push(game.visibility === 'PUBLIC' ? 'Public' : 'Private');
    if (game.rating != null) meta.push(game.rating + '% liked');
    var updated = updatedLabel(game.updated);
    var href = game.url || (game.placeId ? 'https://www.roblox.com/games/' + game.placeId : '');
    var inBrowser = webportPlace(game);
    return (
      '<div class="tile roblox-tile">' +
      '<a class="roblox-open" href="#browser" data-roblox-url="' + esc(href) + '">' +
      '<span class="cover"><span class="mono" aria-hidden="true">' + initials + '</span>' + art + '</span>' +
      '<span class="tile-name">' + esc(game.name) + '</span>' +
      (meta.length ? '<span class="roblox-tile-meta">' + esc(meta.join(' · ')) + '</span>' : '') +
      (updated ? '<span class="roblox-tile-meta">' + esc(updated) + '</span>' : '') +
      '</a>' +
      (inBrowser
        ? '<button type="button" class="roblox-webport" data-webport-place="' + esc(inBrowser) +
          '" aria-label="Play ' + esc(game.name) + ' in the webport">Play in browser</button>'
        : '') +
      '</div>'
    );
  }

  function message(title, body) {
    return '<div class="roblox-empty"><h2>' + esc(title) + '</h2><p>' + esc(body) + '</p></div>';
  }

  function grid(games) {
    return '<div class="roblox-grid">' + games.map(card).join('') + '</div>';
  }

  function resultsPanel() {
    if (searchLoading) {
      return '<div class="roblox-empty"><span class="roblox-spin" role="status" aria-label="Searching"></span><p>Searching Roblox…</p></div>';
    }
    if (state.error) return message(state.errorUnavailable ? 'Roblox is not set up here' : 'Could not search', state.error);
    if (!state.results) return '';
    var games = state.results.games || [];
    if (!games.length) return message('No results', 'Nothing on Roblox matched "' + state.query + '". Try a different name.');
    return (
      '<p class="roblox-count">' + games.length + ' result' + (games.length === 1 ? '' : 's') + ' for "' + esc(state.query) + '"</p>' +
      grid(games)
    );
  }

  function ownPanel() {
    if (ownLoading || !own) {
      return '<div class="roblox-empty"><span class="roblox-spin" role="status" aria-label="Loading experiences"></span><p>Loading experiences…</p></div>';
    }
    if (own.unreachable) {
      return message('Roblox is not set up here', own.warning || 'This deployment has no Roblox API.');
    }
    if (own.configured === false) {
      return message('Not connected yet', own.warning || 'Set ROBLOX_USER_ID on the server to list this account\'s experiences.');
    }
    var games = own.games || [];
    if (!games.length) {
      return message('No public experiences', 'This account has no public experiences yet. Search above to find any experience on Roblox and launch it from here.');
    }
    return (
      '<p class="roblox-count">' + games.length + ' public experience' + (games.length === 1 ? '' : 's') + ' on this account</p>' +
      grid(games)
    );
  }

  /* webblox-built signs itself in on its own origin, so the portal's cookie
     vault is only meaningful for the classic webport. */
  function isWebblox() {
    return Boolean(state.webport && state.webport.url && state.webport.mode === 'webblox');
  }

  /* Compact status strip for the per-visitor Roblox cookie. It appears only
     when a classic webport is configured, because the cookie has no other use. */
  function vaultBar() {
    if (!state.webport || !state.webport.url || isWebblox()) return '';
    var connected = !!state.webport.hasSession;
    return (
      '<div class="roblox-vault' + (connected ? ' is-connected' : '') + '">' +
      '<span class="roblox-vault-dot" aria-hidden="true"></span>' +
      '<span class="roblox-vault-text">' + (connected
        ? '<b>Cookie connected</b><span>In-browser play uses your alt account. Disconnect when you are done.</span>'
        : '<b>In-browser play needs a cookie</b><span>Connect an alt account to play on the webport. Never use your main account.</span>') +
      '</span>' +
      '<button type="button" class="roblox-vault-btn" data-roblox-vault="' + (connected ? 'disconnect' : 'open') + '"' +
      (state.vaultBusy ? ' disabled' : '') + '>' + (connected ? 'Disconnect' : 'Connect Alt Cookie') + '</button>' +
      '</div>'
    );
  }

  /* Local keys the webport writes on this origin: the Wisp choice and the
     cookie jar that holds the visitor's Roblox session. */
  var WEBPORT_KEYS = ['blox.wisp', 'blox.cookies', 'blox.manual'];

  function readStoredJar() {
    try {
      var jar = JSON.parse(localStorage.getItem('blox.cookies') || '[]');
      return Array.isArray(jar) ? jar : [];
    } catch (error) {
      return [];
    }
  }

  /* Only the session cookie goes on sign-out; the engine's own data and the
     rest of the jar are untouched, so signing back in is one paste. */
  function dropStoredSession() {
    try {
      var kept = readStoredJar().filter(function (cookie) {
        return !cookie || cookie.name !== '.ROBLOSECURITY';
      });
      localStorage.setItem('blox.cookies', JSON.stringify(kept));
      localStorage.removeItem('blox.manual');
    } catch (error) {}
  }

  /* Delete all Roblox data: everything this site stored for the webport, plus
     every byte of the engine's own storage. The portal's sealed cookie is
     cleared by the DELETE in forgetRobloxData(); nothing leaves the browser. */
  async function clearWebportStorage() {
    WEBPORT_KEYS.forEach(function (key) {
      try { localStorage.removeItem(key); } catch (error) {}
    });
    // The engine keeps the game's files in the origin private file system under
    // rbx-storage-*; its caches and service worker hold the rest.
    try {
      if (navigator.storage && navigator.storage.getDirectory) {
        var root = await navigator.storage.getDirectory();
        var names = [];
        for await (var entry of root.entries()) {
          if (entry[0].indexOf('rbx-storage-') === 0) names.push(entry[0]);
        }
        for (var index = 0; index < names.length; index += 1) {
          await root.removeEntry(names[index], { recursive: true });
        }
      }
    } catch (error) {}
    try {
      if (window.caches) {
        var keys = await caches.keys();
        await Promise.all(keys.filter(function (key) {
          return /blox|roblox/i.test(key);
        }).map(function (key) { return caches.delete(key); }));
      }
    } catch (error) {}
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        var registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.filter(function (registration) {
          return registration.scope.indexOf('/roblox/webport/') !== -1;
        }).map(function (registration) { return registration.unregister(); }));
      }
    } catch (error) {}
  }

  function serverForget() {
    return fetch('/api/roblox/session', { method: 'DELETE', headers: { accept: 'application/json' } })
      .catch(function () { return null; });
  }

  /* Everything this section can erase, in one place: the portal's sealed
     cookie (when classic mode used it) and everything the webport stored here. */
  async function forgetRobloxData(all) {
    state.dataBusy = true;
    state.dataNotice = '';
    render();
    if (all) {
      await clearWebportStorage();
    } else {
      dropStoredSession();
    }
    await serverForget();
    if (state.webport) state.webport.hasSession = false;
    state.dataBusy = false;
    state.dataNotice = all
      ? 'Every Roblox cookie, game file and cached copy stored by this site has been deleted.'
      : 'Signed out. Open Play in browser again to sign in with another account.';
    render();
  }

  /* Always available once a webport is configured, because the only copy of
     the session lives in this browser and the visitor must be able to erase it
     without hunting through devtools. */
  function dataBar() {
    if (!state.webport || !state.webport.url) return '';
    return (
      '<div class="roblox-vault roblox-data">' +
      '<span class="roblox-vault-text">' +
      '<b>Roblox data on this device</b>' +
      '<span>' + (state.dataNotice || 'The sign-in, game files and cached engine live in this browser. Clear them any time.') + '</span>' +
      '</span>' +
      '<button type="button" class="roblox-vault-btn" data-roblox-data="signout"' + (state.dataBusy ? ' disabled' : '') + '>Sign out</button>' +
      '<button type="button" class="roblox-vault-btn is-danger" data-roblox-data="purge"' + (state.dataBusy ? ' disabled' : '') + '>Delete all data</button>' +
      '</div>'
    );
  }

  function vaultModal() {
    if (!state.vaultOpen) return '';
    return (
      '<div class="roblox-modal" data-roblox-vault-modal>' +
      '<div class="roblox-modal-card" role="dialog" aria-modal="true" aria-labelledby="roblox-vault-title">' +
      '<h2 id="roblox-vault-title">Connect a Roblox alt account</h2>' +
      '<p class="roblox-modal-warn"><b>Use an alt account only.</b> A .ROBLOSECURITY cookie is full control of that account, and Roblox may flag third-party clients. Never paste your main account here.</p>' +
      (state.vaultNotice ? '<p class="roblox-modal-note" role="status">' + esc(state.vaultNotice) + '</p>' : '') +
      '<label class="roblox-modal-label" for="roblox-vault-cookie">.ROBLOSECURITY value</label>' +
      '<textarea id="roblox-vault-cookie" class="roblox-modal-input" rows="4" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="_|WARNING:-DO-NOT-SHARE-THIS...">' + esc(state.vaultDraft) + '</textarea>' +
      '<p class="roblox-modal-note">The portal seals it with AES-256-GCM in an HttpOnly cookie for 7 days. The webport only receives it through a single-use launch ticket, and it never appears in this page\'s source.</p>' +
      (state.vaultError ? '<p class="roblox-modal-error" role="alert">' + esc(state.vaultError) + '</p>' : '') +
      '<div class="roblox-modal-actions">' +
      '<button type="button" class="roblox-vault-btn" data-roblox-vault="save"' + (state.vaultBusy ? ' disabled' : '') + '>' + (state.vaultBusy ? 'Saving…' : 'Save cookie') + '</button>' +
      '<button type="button" class="roblox-vault-btn is-quiet" data-roblox-vault="close">Cancel</button>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  function render() {
    if (!root) return;
    var warning = own && own.warning && state.mode === 'own'
      ? '<p class="roblox-warning" role="status">' + esc(own.warning) + '</p>'
      : '';
    root.innerHTML =
      '<div class="roblox-head">' +
      '<div><h1>Roblox</h1>' +
      '<p class="roblox-sub">Find any experience on Roblox and open it through this site\'s browser proxy. The proxy loads the experience page; the game itself still runs in Roblox\'s own client, because Roblox has no embeddable player. Sign in on Roblox to play as yourself.' +
      (state.webport && state.webport.url
        ? isWebblox()
          ? ' Cards also offer Play in browser, which runs the self-hosted Roblox client in a window of its own, served from this site and routed through its Wisp proxy. Its toolbar has Lock mouse for the camera; sign in there with an alt account.'
          : ' Cards also offer Play in browser, which runs the experience on the self-hosted webport with the Roblox cookie you connect here (alt account only).'
        : '') +
      '</p></div>' +
      '</div>' +
      vaultBar() +
      dataBar() +
      '<form class="roblox-search" role="search" data-roblox-search>' +
      '<label class="sr-only" for="roblox-search-input">Search Roblox experiences</label>' +
      '<input id="roblox-search-input" name="q" type="search" autocomplete="off" placeholder="Search Roblox experiences, e.g. tower defense" value="' + esc(state.query) + '">' +
      '<button type="submit">Search</button>' +
      (state.mode === 'search' ? '<button type="button" class="roblox-clear" data-roblox-clear>Back to my experiences</button>' : '') +
      '</form>' +
      warning +
      (state.mode === 'search' ? resultsPanel() : ownPanel()) +
      vaultModal();
    wire();
  }

  /* Cards open the official page through the portal's own proxy rather than a
     new tab. The game still needs Roblox's client to actually run; the proxy
     only serves the web page. */
  function openInBrowser(url) {
    if (!url) return;
    if (window.SlipstreamBrowser && typeof window.SlipstreamBrowser.open === 'function') {
      window.SlipstreamBrowser.open(url);
      return;
    }
    location.hash = 'browser';
  }

  function openVault(notice) {
    state.vaultOpen = true;
    state.vaultError = '';
    state.vaultNotice = notice || '';
    render();
    var input = root.querySelector('#roblox-vault-cookie');
    if (input) input.focus();
  }

  function closeVault() {
    state.vaultOpen = false;
    state.vaultError = '';
    state.vaultNotice = '';
    state.vaultDraft = '';
    render();
  }

  function saveCookie() {
    var field = root.querySelector('#roblox-vault-cookie');
    var value = String((field ? field.value : state.vaultDraft) || '').trim();
    state.vaultDraft = value;
    if (!value) {
      state.vaultError = 'Paste the .ROBLOSECURITY value first.';
      render();
      return;
    }
    if (value.indexOf(COOKIE_MARK) === -1) {
      state.vaultError = 'That does not look like a .ROBLOSECURITY cookie. Copy the whole WARNING:-DO-NOT-SHARE-THIS value.';
      render();
      return;
    }
    state.vaultBusy = true;
    state.vaultError = '';
    render();
    fetch('/api/roblox/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ cookie: value }),
    })
      .then(function (response) {
        return readJson(response).catch(function () { return {}; }).then(function (body) {
          if (!response.ok) throw new Error((body && body.error) || 'Could not save the cookie.');
          return body;
        });
      })
      .then(function () {
        if (state.webport) state.webport.hasSession = true;
        state.vaultBusy = false;
        state.vaultDraft = '';
        state.vaultOpen = false;
        state.vaultNotice = '';
        render();
      })
      .catch(function (error) {
        state.vaultBusy = false;
        state.vaultError = error.message || 'Could not save the cookie.';
        render();
      });
  }

  function disconnect() {
    state.vaultBusy = true;
    state.vaultError = '';
    render();
    fetch('/api/roblox/session', { method: 'DELETE', headers: { accept: 'application/json' } })
      .then(function (response) {
        return readJson(response).catch(function () { return {}; }).then(function (body) {
          if (!response.ok) throw new Error((body && body.error) || 'Could not disconnect.');
          return body;
        });
      })
      .then(function () {
        if (state.webport) state.webport.hasSession = false;
        state.vaultBusy = false;
        state.vaultDraft = '';
        state.vaultError = '';
        render();
      })
      .catch(function (error) {
        state.vaultBusy = false;
        state.vaultError = error.message || 'Could not disconnect.';
        state.vaultOpen = true;
        render();
      });
  }

  /* The client is served by this site itself (/roblox/webport/), and it still
     has to run as its own top-level document: its engine needs
     SharedArrayBuffer, which no document inside a normal page can have, and the
     proxy would hand it an opaque origin. So the launch opens a window of its
     own, on this domain, and leaves the site underneath. */
  function launchWebport(placeId) {
    if (!placeId || !state.webport || !state.webport.url) return;
    if (!isWebblox() && !state.webport.hasSession) {
      openVault('Connect your Roblox cookie to play this experience in the browser.');
      return;
    }
    var url = '/api/roblox/launch?id=' + encodeURIComponent(placeId);
    var size = 'popup=yes,width=1280,height=800,left=' +
      Math.max(0, Math.round((screen.availWidth - 1280) / 2)) + ',top=' +
      Math.max(0, Math.round((screen.availHeight - 800) / 2));
    var win = window.open(url, 'abyss-roblox-webport', size);
    if (!win) window.open(url, '_blank', 'noopener');
  }

  function wire() {
    var grid = root.querySelector('.roblox-grid');
    if (grid) {
      grid.addEventListener('click', function (event) {
        var webport = event.target.closest('[data-webport-place]');
        if (webport) {
          event.preventDefault();
          launchWebport(webport.getAttribute('data-webport-place'));
          return;
        }
        var card = event.target.closest('[data-roblox-url]');
        if (!card) return;
        event.preventDefault();
        openInBrowser(card.getAttribute('data-roblox-url'));
      });
    }
    var form = root.querySelector('[data-roblox-search]');
    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var input = form.querySelector('input[name="q"]');
        runSearch(input ? input.value : '');
      });
    }
    var clear = root.querySelector('[data-roblox-clear]');
    if (clear) {
      clear.addEventListener('click', function () {
        state.mode = 'own';
        state.query = '';
        state.results = null;
        state.error = '';
        render();
        load(false);
      });
    }
    Array.prototype.forEach.call(root.querySelectorAll('[data-roblox-data]'), function (button) {
      button.addEventListener('click', function (event) {
        event.preventDefault();
        if (state.dataBusy) return;
        var action = button.getAttribute('data-roblox-data');
        if (action === 'signout') {
          forgetRobloxData(false);
          return;
        }
        if (action === 'purge' && window.confirm('Delete every Roblox cookie, game file and cached engine copy this site stored in this browser? This cannot be undone.')) {
          forgetRobloxData(true);
        }
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-roblox-vault]'), function (button) {
      button.addEventListener('click', function (event) {
        event.preventDefault();
        var action = button.getAttribute('data-roblox-vault');
        if (action === 'open') openVault('');
        else if (action === 'close') closeVault();
        else if (action === 'save') saveCookie();
        else if (action === 'disconnect') disconnect();
      });
    });
    var modal = root.querySelector('[data-roblox-vault-modal]');
    if (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal) closeVault();
      });
      modal.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeVault();
        }
      });
    }
    var field = root.querySelector('#roblox-vault-cookie');
    if (field) {
      field.addEventListener('input', function () {
        state.vaultDraft = field.value;
      });
    }
  }

  function runSearch(query) {
    var text = String(query || '').trim();
    state.query = text;
    if (text.length < 2) {
      state.mode = 'own';
      state.results = null;
      state.error = '';
      render();
      return;
    }
    state.mode = 'search';
    state.error = '';
    state.errorUnavailable = false;
    state.results = null;
    searchLoading = true;
    render();
    fetch('/api/roblox/search?q=' + encodeURIComponent(text), { headers: { accept: 'application/json' } })
      .then(function (response) {
        return readJson(response).then(function (body) {
          if (!response.ok) throw new Error((body && body.error) || 'Search failed.');
          return body;
        });
      })
      .then(function (payload) {
        state.results = payload;
        state.webport = payload.webport || state.webport;
      })
      .catch(function (error) {
        state.error = error.message || 'Try again in a moment.';
        state.errorUnavailable = Boolean(error && error.unavailable);
      })
      .finally(function () {
        searchLoading = false;
        render();
      });
  }

  function load(force) {
    if (!root) root = document.getElementById('roblox-root');
    if (!root || ownLoading) return;
    if (own && !force) return render();
    ownLoading = true;
    render();
    fetch('/api/roblox/games', { headers: { accept: 'application/json' } })
      .then(function (response) {
        return readJson(response).then(function (body) {
          if (!response.ok) {
            throw new Error((body && body.error) || 'Could not load experiences.');
          }
          return body;
        });
      })
      .then(function (payload) {
        own = payload;
        state.webport = payload.webport || state.webport;
      })
      .catch(function (error) {
        own = {
          configured: false,
          unreachable: Boolean(error && error.unavailable),
          games: [],
          warning: error.message || 'Try again in a moment.',
        };
      })
      .finally(function () {
        ownLoading = false;
        render();
      });
  }

  window.AbyssRoblox = {
    mount: function () {
      root = document.getElementById('roblox-root');
      load(false);
    },
    refresh: function () {
      own = null;
      load(true);
    },
  };
})();
