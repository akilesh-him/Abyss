/* UBGForever app controller: routing, home, apps, search, app pages, player, settings. */
(function () {
  'use strict';
  var U = window.UBGUI, $ = U.$, $$ = U.$$, esc = U.escapeHtml, G = function () { return window.UBGGames; };
  function on(el, event, handler) { if (el) el.addEventListener(event, handler); }
  var apps = (window.SlipstreamApps || []).slice(), sorted = [], category = 'all', sortKey = 'alphabetical', shown = 24, current = null, appsLoaded = false;
  var LEGACY = { 'home-page-view': 'v-home', 'search-page-view': 'v-search', 'app-details-view': 'v-app', 'app-player-view': 'v-player', 'browser-page-view': 'v-browser', 'game-vault-view': 'v-games', 'settings-page-view': 'v-settings' };
  var NAV = { 'v-home': 'home', 'v-games': 'games', 'v-apps': 'apps', 'v-app': 'apps', 'v-search': '', 'v-browser': 'browser', 'v-vms': 'vms', 'v-vm': 'vm', 'v-movies': 'movies', 'v-music': 'music', 'v-roblox': 'roblox', 'v-runner': 'runner', 'v-firefox': 'firefox', 'v-chat': 'chat', 'v-settings': '', 'v-ai': 'ai', 'v-arcade': 'arcade' };

  function featureEnabled(name) { return !window.AbyssFeatures || window.AbyssFeatures[name] !== false; }

  function applyFeatureGates() {
    $$('[data-feature]').forEach(function (el) {
      var f = el.getAttribute('data-feature');
      if (f && !featureEnabled(f)) el.hidden = true;
    });
  }

  /* ---------- views ---------- */
  function showView(id) {
    id = LEGACY[id] || id;
    if (id === 'v-player') { $('#v-player').hidden = false; document.body.style.overflow = 'hidden'; return; }
    $('#v-player').hidden = true; document.body.style.overflow = '';
    document.body.classList.toggle('browser-active', id === 'v-browser');
    document.body.classList.toggle('ai-active', id === 'v-ai');
    // A view hosted inside a desktop window keeps showing there; only the
    // views in the main app column follow the route.
    //
    // On the desktop layout #v-home is the wallpaper, so it stays mounted
    // behind open windows: opening Games or Browser used to hide it and take
    // the desktop icons with it. Page routes (Settings, Apps…) still replace
    // it, and can never stack underneath it.
    var osLayout = !!(window.UBG && window.UBG.settings && window.UBG.settings.layout === 'os');
    var target = document.getElementById(id);
    var targetInWindow = !!(target && target.closest('.os-window-body'));
    $$('.view').forEach(function (v) {
      if (v.closest('.os-window-body')) { v.hidden = false; return; }
      if (osLayout && targetInWindow) { v.hidden = v.id !== 'v-home'; return; }
      v.hidden = v.id !== id;
    });
    window.dispatchEvent(new CustomEvent('slipstreamnavigate', { detail: { view: id } }));
    var key = NAV[id] || '';
    $$('[data-nav]').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === key); });
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    if (id === 'v-movies' && window.AbyssMovies) window.AbyssMovies.mount();
    if (id === 'v-music' && window.AbyssMusic) window.AbyssMusic.mount();
    if (id === 'v-roblox' && window.AbyssRoblox) window.AbyssRoblox.mount();
    if (id === 'v-runner' && window.AbyssExeRunner) window.AbyssExeRunner.mount();
    if (id === 'v-firefox' && window.AbyssFirefoxWasm) window.AbyssFirefoxWasm.mount();
    if (id === 'v-browser' && window.UBGBrowserInit) window.UBGBrowserInit();
  }
  window.showView = showView;

  function route() {
    var h = decodeURIComponent((location.hash || '#home').slice(1)), p = h.split('/'), a = p[0], rest = p.slice(1).join('/');
    var layout = window.UBG.settings.layout;
    if (layout === 'games' && (!['games', 'play', 'settings', 'chat', 'billing', 'account', 'vms', 'vm'].includes(a) || (a === 'play' && !byId(rest)))) {
      location.hash = 'games';
      return;
    }
    if (layout === 'proxy' && !['browser', 'settings', 'chat', 'billing', 'account', 'vms', 'vm'].includes(a)) {
      location.hash = 'browser';
      return;
    }
    if (a === 'app' && rest) return openApp(rest, false);
    if (a === 'play' && rest) { var ap = byId(rest); if (ap) { current = ap; return launchPlayer(false); } return showView(layout === 'games' ? 'v-games' : 'v-home'); }
    if (a === 'category') return showApps(rest || 'all');
    if (a === 'search') return runSearch(rest);
    if (a === 'games') { showView('v-games'); if (G()) G().openWith(rest || ''); return; }
    if (a === 'ai') return showView('v-ai');
    if (a === 'apps') return showApps('all');
    if (a === 'settings') { renderSettings(); return showView('v-settings'); }
    if (a === 'billing') return showView('v-billing');
    if (a === 'browser') { if (!featureEnabled('browser')) return showView('v-home'); return showView('v-browser'); }
    if (a === 'arcade') {
      showView('v-arcade');
      if (window.UBGArcade) {
        window.UBGArcade.init();
        window.UBGArcade.loadCatalog().then(function () { window.UBGArcade.renderGrid(); });
      }
      return;
    }
    if (a === 'play-arcade' && rest) {
      showView('v-arcade');
      if (window.UBGArcade) {
        window.UBGArcade.init();
        window.UBGArcade.loadCatalog().then(function () {
          var g = window.UBGArcade.games.find(function (x) { return x.id === rest; });
          if (g) window.UBGArcade.launch(g.id, g.engine.urls, g.name || g.id);
        });
      }
      return;
    }
  if (a === 'vms') { if (!featureEnabled('cloudVms')) return showView('v-home'); return showView('v-vms'); }
  if (a === 'vm') { if (!featureEnabled('cloudVms')) return showView('v-home'); return showView('v-vm'); }
    if (a === 'movies') { if (!featureEnabled('movies')) return showView('v-home'); return showView('v-movies'); }
    if (a === 'music') { if (!featureEnabled('music')) return showView('v-home'); return showView('v-music'); }
    if (a === 'roblox') return showView('v-roblox');
    if (a === 'runner') { if (!featureEnabled('runner')) return showView('v-home'); return showView('v-runner'); }
    if (a === 'firefox') return showView('v-firefox');
    if (a === 'chat') { showView('v-chat'); return; }
    if (a === 'profile') { location.hash = 'settings'; return; }
    if (a === 'account') {
      var accountView = $('#v-account');
      if (!accountView) return;
      showView('v-account');
      accountView.hidden = false;
      try {
        if (window.UBGProfile && typeof window.UBGProfile.renderAccount === 'function') {
          window.UBGProfile.renderAccount(rest || 'signin');
        }
      } catch (accountRenderError) {
        console.error('Account page renderer failed:', accountRenderError);
      }
      if (!accountView.innerHTML.trim()) {
        var creatingAccount = rest === 'signup';
        accountView.innerHTML = '<div class="account-auth-shell"><a class="account-auth-back" href="#home">← Back to Abyss</a><div class="account-auth-card"><div class="account-auth-brand">ABYSS</div><h1>' + (creatingAccount ? 'Create your account' : 'Welcome back') + '</h1><p class="account-auth-intro">Sign in to continue to AI, Chat, and your synced profile.</p><form id="account-fallback-form" class="account-auth-form"><label class="p-label">Email<input class="input" id="account-fallback-email" type="email" autocomplete="email" required></label><label class="p-label">Password<input class="input" id="account-fallback-password" type="password" autocomplete="current-password" required></label><button class="p-btn primary account-auth-submit" type="submit">Sign in</button></form><p class="p-account-status" id="account-fallback-status" role="status">Enter your account details to continue.</p><div class="account-auth-switch">New to Abyss? <a href="#account/signup">Create an account</a></div></div></div>';
        var fallbackForm = accountView.querySelector('#account-fallback-form');
        fallbackForm.addEventListener('submit', async function (event) {
          event.preventDefault();
          var status = accountView.querySelector('#account-fallback-status');
          var client = window.UBG_SUPABASE;
          if (!client || !client.auth || !client.auth.signInWithPassword) {
            status.textContent = 'Sign-in service is unavailable. Please try again later.';
            return;
          }
          var submit = fallbackForm.querySelector('button[type="submit"]');
          submit.disabled = true;
          submit.textContent = 'Signing in…';
          try {
            var result = await client.auth.signInWithPassword({
              email: accountView.querySelector('#account-fallback-email').value.trim(),
              password: accountView.querySelector('#account-fallback-password').value
            });
            if (result.error) throw result.error;
            status.textContent = 'Signed in successfully. You can return to AI or Chat.';
          } catch (error) {
            status.textContent = error.message || 'Could not sign in. Please try again.';
          } finally {
            submit.disabled = false;
            submit.textContent = 'Sign in';
          }
        });
      }
      accountView.hidden = false;
      return;
    }
    renderHome(); showView('v-home');
  }

  /* ---------- data ---------- */
  function byId(id) { return apps.filter(function (a) { return String(a.id) === String(id); })[0]; }
  function plain(html) { return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
  function loadApps() {
    var c = window.UBG_SUPABASE;
    if (!c) { appsLoaded = true; return Promise.resolve(); }
    return Promise.resolve(c.from('apps').select('*')).then(function (res) {
      if (res && !res.error && res.data) apps = (window.SlipstreamApps || []).concat(res.data.filter(function (a) { return !window.SlipstreamApps.some(function (b) { return String(a.id) === b.id; }); }));
    }).catch(function (e) { console.error('Data fetch error:', e); }).then(function () { appsLoaded = true; sortApps(); renderHome(); renderApps();  });
  }
  function sortApps() {
    sorted = apps.filter(function (a) { return category === 'all' || a.category === category; });
    var by = { alphabetical: function (a, b) { return (a.name || '').localeCompare(b.name || ''); }, downloads: function (a, b) { return (b.downloads || 0) - (a.downloads || 0); }, likes: function (a, b) { return (b.likes || 0) - (a.likes || 0); }, newest: function (a, b) { return new Date(b.created_at || 0) - new Date(a.created_at || 0); } };
    sorted.sort(by[sortKey] || by.alphabetical);
  }

  /* ---------- tiles ---------- */
  function appIcon(a, cls) {
    var fb = window.UBG && window.UBG.iconFallback ? window.UBG.iconFallback() : '';
    return a.img ? '<img class="' + cls + '" src="' + esc(a.img) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + fb + '\'">' : '<div class="' + cls + '"></div>';
  }
  function appTile(a) {
    return '<a class="app-tile" href="#app/' + esc(a.id) + '">' + appIcon(a, 'app-ico') + '<div><b>' + esc(a.name) + '</b><small>' + esc(a.category || 'App') + '</small><p>' + esc(plain(a.description)) + '</p></div></a>';
  }

  /* ---------- home ---------- */
  function renderCollage() {
    var el = $('#collage'), g = G(); if (!el || !g) return;
    var picks = g.featured(6);
    el.innerHTML = [picks.slice(0, 3), picks.slice(3, 6)].map(function (row) { return '<div class="collage-row"><div class="collage-track">' + row.map(function (x) { return g.tileHtml(x, { noFav: true }); }).join('') + '</div></div>'; }).join('');
  }
  function renderHome() {
    var g = G();
    var n = $('#hx-count'); if (n && g) n.textContent = g.total().toLocaleString();
    var na = $('#hx-apps'); if (na) na.textContent = apps.length.toLocaleString();
    var name = window.UBGStore && window.UBGStore.get().profile.name;
    var eb = $('#hero-eyebrow'); if (eb) eb.textContent = name && name !== 'Player' ? 'Welcome back, ' + name : '';
    renderCollage();
    var rec = g ? g.recent(12) : [], cont = $('#blk-continue');
    cont.hidden = !rec.length;
    $('#continue-track').innerHTML = rec.map(function (x) { return g.tileHtml(x); }).join('');
    $('#home-games').innerHTML = g ? g.featured(14).map(function (x) { return g.tileHtml(x); }).join('') : '';
    renderDailyPortal(g);
    var top = apps.slice().sort(function (a, b) { return (b.downloads || 0) - (a.downloads || 0); }).slice(0, 6);
    $('#blk-trending').hidden = !top.length;
    $('#trending').innerHTML = top.map(function (a, i) {
      return '<li><a class="rank-item" href="#app/' + esc(a.id) + '"><span class="rank-n">' + (i + 1) + '</span>' + appIcon(a, 'rank-ph') + '<div><b>' + esc(a.name) + '</b><small>' + esc(a.category || 'App') + '</small></div></a></li>';
    }).join('');
  }

  function renderDailyPortal(games) {
    var helper = window.SlipstreamDailyPortal, name = $('#daily-portal-game');
    var button = $('#daily-portal-play'), date = $('#daily-portal-date');
    if (!helper || !games || !name || !button) return;
    var today = helper.dateKey(), game = helper.choose(games.dailyGames(), today);
    date.textContent = 'Shared daily pick · ' + new Date(today + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' });
    if (!game) {
      name.textContent = 'No games are available yet';
      button.disabled = true;
      return;
    }
    name.textContent = game.name;
    button.disabled = false;
    button.setAttribute('data-game-id', game.id);
    button.textContent = U.ls('abyss_daily_portal_completed', '') === today ? 'Portal visited today' : "Open today's portal";
  }

  /* ---------- apps page ---------- */
  function showApps(cat) {
    category = cat || 'all'; shown = 24; sortApps(); renderApps(); showView('v-apps');
  }
  function renderApps() {
    var cats = ['all'].concat(apps.map(function (a) { return a.category; }).filter(function (c, i, arr) { return c && arr.indexOf(c) === i; }).sort());
    $('#cat-chips').innerHTML = cats.map(function (c) { return '<button type="button" class="chip' + (c === category ? ' on' : '') + '" data-cat="' + esc(c) + '">' + (c === 'all' ? 'All' : esc(c)) + '</button>'; }).join('');
    $('#apps-title').textContent = category === 'all' ? 'All apps' : category;
    var grid = $('#apps-grid');
    if (!appsLoaded) grid.innerHTML = '<div class="empty"><b>Loading apps…</b></div>';
    else if (!sorted.length) grid.innerHTML = '<div class="empty"><b>No apps here yet</b>Check back soon, or try another category.</div>';
    else grid.innerHTML = sorted.slice(0, shown).map(appTile).join('');
    $('#apps-more').hidden = shown >= sorted.length;
  }

  /* ---------- search ---------- */
  function score(a, q) {
    var n = (a.name || '').toLowerCase(), c = (a.category || '').toLowerCase(), d = plain(a.description).toLowerCase(), dev = (a.developer || '').toLowerCase(), s = 0;
    if (n === q) s += 100; else if (n.indexOf(q) === 0) s += 60; else if (n.indexOf(q) !== -1) s += 40;
    if (c.indexOf(q) !== -1) s += 30;
    q.split(/\s+/).forEach(function (t) { if (t.length > 1) { if (n.indexOf(t) !== -1) s += 15; if (c.indexOf(t) !== -1) s += 10; if (dev.indexOf(t) !== -1) s += 8; if (d.indexOf(t) !== -1) s += 5; } });
    return s;
  }
  function findApps(q) {
    q = String(q || '').toLowerCase().trim(); if (!q) return [];
    return apps.map(function (a) { return { a: a, s: score(a, q) }; }).filter(function (x) { return x.s > 0; }).sort(function (x, y) { return y.s - x.s; }).map(function (x) { return x.a; });
  }
  function runSearch(q) {
    q = String(q || '').trim();
    var g = G(), games = g ? g.search(q, 24) : [], total = g ? g.countMatches(q) : 0, found = findApps(q);
    $('#search-title').textContent = q ? 'Results for “' + q + '”' : 'Search';
    var html = '';
    if (games.length) html += '<section class="block"><div class="block-head"><h2>Games</h2>' + (total > games.length ? '<a class="more" href="#games/' + encodeURIComponent(q) + '">See all ' + total + ' →</a>' : '') + '</div><div class="g-grid">' + games.map(function (x) { return g.tileHtml(x); }).join('') + '</div></section>';
    if (found.length) html += '<section class="block"><div class="block-head"><h2>Apps</h2></div><div class="app-grid">' + found.map(appTile).join('') + '</div></section>';
    if (!html) html = '<div class="empty"><b>' + (q ? 'Nothing found for “' + esc(q) + '”' : 'Type something to search') + '</b>Try a different word, or browse everything.<br><a class="btn outline" href="#games">Browse games</a></div>';
    $('#search-body').innerHTML = html;
    showView('v-search');
  }
  function goSearch(q) { q = String(q || '').trim(); if (!q) return; hideSuggest(); location.hash = 'search/' + encodeURIComponent(q); }

  var sel = -1;
  function hideSuggest() { var s = $('#suggest'); s.hidden = true; s.innerHTML = ''; sel = -1; }
  function showSuggest(q) {
    q = q.trim(); var s = $('#suggest'); if (!q) return hideSuggest();
    var g = G(), gm = g ? g.search(q, 4) : [], am = findApps(q).slice(0, 4), items = [];
    gm.forEach(function (x) { items.push('<button type="button" data-g="' + esc(x.id) + '"><span class="mini">' + g.coverHtml(x) + '</span>' + esc(x.name) + '<small>Game</small></button>'); });
    am.forEach(function (x) { items.push('<button type="button" data-a="' + esc(x.id) + '"><span class="mini">' + (x.img ? '<img src="' + esc(x.img) + '" alt="">' : '') + '</span>' + esc(x.name) + '<small>App</small></button>'); });
    items.push('<button type="button" data-q="1">Search all for “' + esc(q) + '”</button>');
    s.innerHTML = items.join(''); s.hidden = false; sel = -1;
  }

  /* ---------- app details ---------- */
  function openApp(id, push) {
    var a = byId(id);
    if (!a) { if (!appsLoaded) { current = null; return; } return showView('v-home'); }
    current = a;
    if (push !== false) location.hash = 'app/' + a.id;
    $('#detail-app-img').src = a.img || ''; $('#detail-app-title').textContent = a.name || '';
    $('#detail-cat').textContent = a.category || 'App';
    $('#detail-play').textContent = a.proxy_url || String(a.id).startsWith('slipstream-') ? 'Open app' : 'Play now';
    $('#detail-download').hidden = !a.download_url && !a.app_url;
    if (a.proxy_url) $('#detail-download').hidden = true;
    $('#detail-by').textContent = a.developer ? 'by ' + a.developer : '';
    $('#detail-stats').hidden = String(a.id).startsWith('slipstream-');
    $('#detail-stat-downloads').textContent = a.downloads !== undefined ? Number(a.downloads).toLocaleString() : '—';
    $('#detail-stat-filesize').textContent = a.file_size || '—'; $('#detail-stat-category').textContent = a.category || '—';
    $('#detail-stat-developer').textContent = a.developer || '—'; $('#detail-stat-submittedby').textContent = a.submitted_by || '—';
    function hideEmpty(id) { var dd = $(id); if (dd && (dd.textContent === '—' || !dd.textContent)) { var row = dd.parentElement; if (row) row.hidden = true; } }
    hideEmpty('#detail-stat-downloads'); hideEmpty('#detail-stat-filesize'); hideEmpty('#detail-stat-category'); hideEmpty('#detail-stat-developer'); hideEmpty('#detail-stat-submittedby');
    var w = $('#detail-desc-wrapper'), c = $('#detail-desc-content'), b = $('#detail-desc-btn');
    c.textContent = a.description || ''; w.classList.add('clamp'); b.textContent = 'Read more'; b.hidden = true;
    showView('v-app');
    setTimeout(function () { if (c.scrollHeight > w.clientHeight + 4) b.hidden = false; else w.classList.remove('clamp'); }, 60);
    var tl = $('#versions-timeline-container'); tl.innerHTML = '';
    tl.previousElementSibling.hidden = String(a.id).startsWith('slipstream-');
    var cl = window.UBG_SUPABASE;
    if (cl) {
      Promise.resolve(cl.from('app_versions').select('*').eq('app_id', a.id).order('release_date', { ascending: false })).then(function (res) {
        if (current !== a || !res || !res.data || !res.data.length) return;
        var seen = {};
        tl.innerHTML = res.data.filter(function (v) { var k = v.version_name || v.id; if (seen[k]) return false; seen[k] = 1; return true; }).map(function (v, i) {
          return '<div><button type="button" data-ver="' + i + '">' + esc(v.version_name || '') + '</button><small>' + (v.release_date ? new Date(v.release_date).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '') + '</small><div class="notes" id="vn-' + i + '" hidden>' + (v.changelog || '') + '</div></div>';
        }).join('');
      }).catch(function () {});
    }
    var rel = apps.filter(function (x) { return x.category === a.category && String(x.id) !== String(a.id); }).slice(0, 3);
    $('#related-apps-grid').innerHTML = rel.length ? rel.map(appTile).join('') : '<p class="muted">No related apps yet.</p>';
  }

  /* ---------- app player ---------- */
  function launchPlayer(push) {
    var a = current; if (!a) return;
    /* Some catalog entries are shortcuts into a built-in view (e.g. the Roblox
       launcher) rather than something that can run inside the player iframe. */
    if (a.view) { location.hash = a.view; return; }
    if (push !== false) {
      location.hash = 'play/' + a.id;
      return;
    }
    showView('v-player');
    window.SlipstreamAppPlayer.open(a);
  }
  function closePlayer() {
    window.SlipstreamAppPlayer.close();
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    var S = window.UBG.settings, T = window.UBG.themes;
    $('#theme-grid').innerHTML = Object.keys(T).map(function (k) { var t = T[k]; return '<button type="button" class="theme-card' + (S.theme === k ? ' on' : '') + '" data-theme-key="' + k + '"><span class="prev"><i style="background:' + t.bg + '"></i><i style="background:' + t.panel + '"></i><i style="background:' + t.accent + '"></i><i style="background:' + t.accent2 + '"></i></span><b>' + t.name + '</b></button>'; }).join('');
    $('#wallpaper-grid').innerHTML = Object.keys(window.UBG.wallpapers).map(function (k) { var wallpaper = window.UBG.wallpapers[k]; return '<button type="button" class="wallpaper-card' + (S.wallpaper === k ? ' on' : '') + '" data-wallpaper-key="' + k + '" aria-pressed="' + (S.wallpaper === k) + '"><span class="wallpaper-preview wallpaper-' + k + '" aria-hidden="true"></span><b>' + wallpaper.name + '</b></button>'; }).join('');
    $('#layout-select').innerHTML = Object.keys(window.UBG.layouts).map(function (k) { return '<option value="' + k + '"' + (S.layout === k ? ' selected' : '') + '>' + window.UBG.layouts[k].name + '</option>'; }).join('');
    $('#toggle-ram-opt').checked = S.ramOpt; $('#toggle-ult-opt').checked = S.ultOpt;
    $('#toggle-ram-opt').setAttribute('aria-checked', String(S.ramOpt)); $('#toggle-ult-opt').setAttribute('aria-checked', String(S.ultOpt)); $('#toggle-effects').setAttribute('aria-checked', String(!!S.effects));
    var noAds = window.AbyssAds ? window.AbyssAds.isEnabled() : S.noAds;
    if ($('#toggle-no-ads')) { $('#toggle-no-ads').checked = !!noAds; $('#toggle-no-ads').setAttribute('aria-checked', String(!!noAds)); }
    document.documentElement.classList.toggle('reduce-motion', !!S.effects);
    window.UBG.paintPlaytime();
    if (window.UBGProfile) window.UBGProfile.renderSettings();
  }
  function buildThemeMenus() {
    var T = window.UBG.themes, S = window.UBG.settings;
    var themePop = $('#theme-pop');
    if (themePop) themePop.innerHTML = '<h3>Theme</h3><div class="theme-dots">' + Object.keys(T).map(function (k) { return '<button type="button" class="theme-dot' + (S.theme === k ? ' on' : '') + '" data-theme-key="' + k + '"><i style="background:linear-gradient(135deg,' + T[k].accent + ',' + T[k].accent2 + ')"></i>' + T[k].name + '</button>'; }).join('') + '</div>';
    var sheetThemes = $('#sheet-themes');
    if (sheetThemes) sheetThemes.innerHTML = Object.keys(T).map(function (k) { return '<button type="button" class="' + (S.theme === k ? 'on' : '') + '" data-theme-key="' + k + '" aria-label="' + T[k].name + '" style="background:linear-gradient(135deg,' + T[k].accent + ',' + T[k].accent2 + ')"></button>'; }).join('');
  }

  /* ---------- events ---------- */
  function bind() {
    on(window, 'hashchange', function () {
      if (document.body.classList.contains('landing') && /^#account(?:\/|$)/.test(location.hash) && window.enterUBGMain) {
        window.enterUBGMain();
        return;
      }
      if (!document.body.classList.contains('landing')) route();
    });
    on(window, 'ubgenter', function () {
      if (!/^#account(?:\/|$)/.test(location.hash)) {
        // Replace the hash without adding a history entry. Using the
        // AbyssEnv helper keeps this working on null origins (file://, data:,
        // about:blank) where history.replaceState can throw a SecurityError.
        var E = window.AbyssEnv;
        if (E && E.route) E.route.replace('home');
        else history.replaceState(null, '', '#home');
      }
      route();
    });
    on(window, 'ubgrecent', function () { if (!$('#v-home').hidden) renderHome(); });
    on(window, 'ubggames', function () { renderHome(); });
    on(window, 'ubgstatechange', function () { if (!$('#v-home').hidden) { var eb = $('#hero-eyebrow'); var name = window.UBGStore.get().profile.name; if (eb) eb.textContent = name && name !== 'Player' ? 'Welcome back, ' + name : ''; } });

    // top search
    var input = $('#search-input');
    on($('#top-search'), 'submit', function (e) { e.preventDefault(); var b = $('#suggest .sel'); if (b) return b.click(); goSearch(input.value); });
    on(input, 'input', function () { showSuggest(input.value); });
    on(input, 'keydown', function (e) {
      var items = $$('#suggest button'); if (!items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach(function (b, i) { b.classList.toggle('sel', i === sel); }); }
      if (e.key === 'Escape') hideSuggest();
    });
    on($('#suggest'), 'mousedown', function (e) { e.preventDefault(); });
    on($('#suggest'), 'click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.g) { hideSuggest(); input.value = ''; G().play(b.dataset.g); }
      else if (b.dataset.a) { hideSuggest(); input.value = ''; location.hash = 'app/' + b.dataset.a; }
      else goSearch(input.value);
    });
    on(input, 'blur', function () { setTimeout(hideSuggest, 120); });
    on(document, 'keydown', function (e) {
      if (e.key === '/' && document.body.classList.contains('landing') === false && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') && $('#v-games').hidden) { e.preventDefault(); input.focus(); }
      if (e.key === 'Escape' && !$('#v-player').hidden && !document.fullscreenElement) closePlayer();
    });

    // hero
    on($('#hero-form'), 'submit', function (e) { e.preventDefault(); window.SlipstreamBrowser.open($('#hero-input').value); });
    on($('#hero-surprise'), 'click', function () { G().surprise(); });
    on($('#hero-shuffle'), 'click', renderCollage);
    on($('#daily-portal-play'), 'click', function () {
      var id = this.getAttribute('data-game-id'), game = G();
      if (!id || !game) return;
      game.play(id);
      U.lsSet('abyss_daily_portal_completed', window.SlipstreamDailyPortal.dateKey());
      this.textContent = 'Portal visited today';
    });

    // apps page
    on($('#cat-chips'), 'click', function (e) { var b = e.target.closest('.chip'); if (!b) return; var c = b.getAttribute('data-cat'); location.hash = c === 'all' ? 'apps' : 'category/' + encodeURIComponent(c); });
    on($('#sort-select'), 'change', function (e) { sortKey = e.target.value; shown = 24; sortApps(); renderApps(); });
    on($('#apps-more'), 'click', function () { shown += 24; renderApps(); });

    // details + player
    on($('#app-back'), 'click', function () { location.hash = 'apps'; });
    on($('#detail-play'), 'click', function () { launchPlayer(true); });
    on($('#detail-download'), 'click', function () {
      if (!current) return; var t = current.download_url || current.app_url; if (!t) return U.toast('No download available for this app');
      var a = document.createElement('a'); a.href = t; a.download = current.name || 'download'; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
    });
    on($('#detail-desc-btn'), 'click', function () { var w = $('#detail-desc-wrapper'), open = w.classList.toggle('clamp'); this.textContent = open ? 'Read more' : 'Show less'; });
    on($('#versions-timeline-container'), 'click', function (e) { var b = e.target.closest('[data-ver]'); if (!b) return; var n = $('#vn-' + b.getAttribute('data-ver')); if (n) n.hidden = !n.hidden; });

    // settings
    var settingsEl = $('#v-settings');
    on(settingsEl, 'click', function (e) {
      var th = e.target.closest('[data-theme-key]'); if (th) return window.UBG.setSiteTheme(th.getAttribute('data-theme-key'));
      var wallpaper = e.target.closest('[data-wallpaper-key]'); if (wallpaper) return window.UBG.setWallpaper(wallpaper.getAttribute('data-wallpaper-key'));
      var ic = e.target.closest('.icon-pick'); if (ic) { window.UBG.setTabIcon(ic.getAttribute('data-icon')); }
    });
    on($('#tab-name-save'), 'click', function () { window.UBG.saveTabName($('#tab-name-input').value); U.toast('Tab name saved'); });
    on($('#toggle-ram-opt'), 'change', function (e) { window.UBG.settings.ramOpt = e.target.checked; U.lsSet('stash_ram_opt', e.target.checked); e.target.setAttribute('aria-checked', String(e.target.checked)); });
    on($('#toggle-ult-opt'), 'change', function (e) { window.UBG.settings.ultOpt = e.target.checked; U.lsSet('stash_ult_opt', e.target.checked); e.target.setAttribute('aria-checked', String(e.target.checked)); });
    on($('#toggle-effects'), 'change', function (e) { window.UBG.settings.effects = e.target.checked; U.lsSet('stash_effects', e.target.checked); e.target.setAttribute('aria-checked', String(e.target.checked)); document.documentElement.classList.toggle('reduce-motion', e.target.checked); });
    on($('#toggle-no-ads'), 'change', function (e) {
      var blocked = e.target.checked;
      window.UBG.settings.noAds = blocked;
      if (window.AbyssAds) window.AbyssAds.set(blocked ? 'true' : 'false');
      e.target.setAttribute('aria-checked', String(blocked));
      U.toast(blocked ? 'Ads and pop-ups blocked' : 'Ads enabled');
    });
    on($('#layout-select'), 'change', function () { window.UBG.setLayout(this.value); });

    if ($('#custom-wallpaper-url-btn')) {
      on($('#custom-wallpaper-url-btn'), 'click', function () {
        var url = ($('#custom-wallpaper-url-input').value || '').trim();
        if (!url) return U.toast('Enter an image URL first');
        window.UBG.setWallpaper('custom', true, url);
        U.toast('Custom wallpaper URL applied');
      });
    }

    if ($('#custom-wallpaper-file-input')) {
      on($('#custom-wallpaper-file-input'), 'change', function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) return U.toast('File is too large (max 8 MB)');
        var reader = new FileReader();
        reader.onload = function (evt) {
          window.UBG.setWallpaper('custom', true, evt.target.result);
          U.toast('Custom wallpaper file applied');
        };
        reader.readAsDataURL(file);
      });
    }

    // theme popover + mobile sheet
    function positionThemePopover() {
      var popover = $('#theme-pop');
      if (!popover || popover.hidden) return;
      var wrap = popover.closest('.theme-wrap');
      if (!wrap) return;
      var btnTheme = $('#btn-theme');
      if (!btnTheme) return;
      var rect = btnTheme.getBoundingClientRect();
      var wrapRect = wrap.getBoundingClientRect();
      var anchorLeft = rect.width - popover.offsetWidth;
      var left = Math.max(12, Math.min(wrapRect.left + anchorLeft, window.innerWidth - popover.offsetWidth - 12));
      popover.style.left = left - wrapRect.left + 'px';
      popover.style.top = -(popover.offsetHeight + 20) + 'px';
    }
    on($('#btn-theme'), 'click', function (e) {
      e.stopPropagation();
      var popover = $('#theme-pop');
      if (!popover) return;
      popover.hidden = !popover.hidden;
      this.setAttribute('aria-expanded', String(!popover.hidden));
      positionThemePopover();
    });
    on(window, 'resize', positionThemePopover);
    on(document, 'click', function (e) {
      var th = e.target.closest('#theme-pop [data-theme-key],#sheet-themes [data-theme-key]'); if (th) window.UBG.setSiteTheme(th.getAttribute('data-theme-key'));
      var themePop = $('#theme-pop');
      var btnTheme = $('#btn-theme');
      if (!e.target.closest('.theme-wrap')) { if (themePop) themePop.hidden = true; if (btnTheme) btnTheme.setAttribute('aria-expanded', 'false'); }
      if (e.target.closest('[data-close="sheet"]')) $('#sheet').hidden = true;
      var op = e.target.closest('[data-open]');
      if (op) { if (op.getAttribute('data-open') === 'chat') window.openCommunityChat && window.openCommunityChat(); else $('#sheet').hidden = false; }
    });
    // Escape closes the mobile sheet and the theme popover, and hands focus
    // back to the control that opened them so keyboard users are never stranded.
    on(document, 'keydown', function (e) {
      if (e.key !== 'Escape') return;
      var sheet = $('#sheet');
      if (sheet && !sheet.hidden) {
        sheet.hidden = true;
        var opener = document.querySelector('[data-open="sheet"]');
        if (opener) opener.focus();
        return;
      }
      var themePop = $('#theme-pop');
      if (themePop && !themePop.hidden) {
        themePop.hidden = true;
        var themeBtn = $('#btn-theme');
        if (themeBtn) { themeBtn.setAttribute('aria-expanded', 'false'); themeBtn.focus(); }
      }
    });
    var chatButton = $('#btn-chat');
    if (chatButton) chatButton.addEventListener('click', function (e) {
      e.preventDefault();
      if (location.hash !== '#chat') location.hash = 'chat';
      else route();
    });
    on(document, 'click', function (e) {
      var chatLink = e.target.closest('a[data-nav="chat"],a[href="#chat"]');
      if (!chatLink) return;
      e.preventDefault();
      if (location.hash !== '#chat') location.hash = 'chat';
      else route();
    });
    on(window, 'ubgtheme', function () { buildThemeMenus(); if (!$('#v-settings').hidden) renderSettings(); });
  }

  function init() {
    buildThemeMenus(); bind(); applyFeatureGates(); renderHome(); renderApps();
    // Direct account links must bypass the opening screen; otherwise the shell stays hidden
    // and route() is intentionally skipped while body.landing is active.
    if (document.body.classList.contains('landing') && /^#account(?:\/|$)/.test(location.hash)) {
      if (window.enterUBGMain) window.enterUBGMain();
      else {
        document.body.classList.remove('landing');
        var shell = document.getElementById('shell');
        if (shell) shell.inert = false;
        route();
      }
    }
    loadApps().then(function () { if (!document.body.classList.contains('landing')) route(); });
    if (!document.body.classList.contains('landing')) route();
  }
  document.addEventListener('DOMContentLoaded', init);
  window.UBGApp = { route: route, apps: function () { return apps; } };
})();
