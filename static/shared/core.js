
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function escapeHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c];
    });
  }
  function formatTime(ts) {
    if (!ts) return 'Never';
    return new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }
  var toastTimer;
  function toast(message) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function ls(key, fallback) {

    var E = window.AbyssEnv;
    var v = E ? E.storage.getItem(key) : (function () { try { return localStorage.getItem(key); } catch (e) { return null; } })();
    return v === null || v === undefined ? fallback : v;
  }
  function lsSet(key, val) {
    var E = window.AbyssEnv;
    if (E) { E.storage.setItem(key, val); return; }
    try { localStorage.setItem(key, val); } catch (e) {}
  }

  window.UBGUI = { $: $, $$: $$, toast: toast, escapeHtml: escapeHtml, formatTime: formatTime, ls: ls, lsSet: lsSet,
    findGameName: function (el) { return (el && (el.getAttribute('data-game-name') || (el.textContent || '').trim())) || ''; } };

  function fetchWithTimeout(input, init, timeoutMs) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs == null ? 5000 : timeoutMs);
    var opts = init ? Object.assign({}, init) : {};
    opts.signal = controller.signal;
    return globalThis.fetch(input, opts).then(function (res) {
      clearTimeout(timer);
      return res;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function iconFallback() {
    return 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="%23221d2c"/><circle cx="24" cy="20" r="7" fill="none" stroke="%23a68369" stroke-width="2"/><path d="M24 28v8" fill="none" stroke="%23a68369" stroke-width="2" stroke-linecap="round"/></svg>';
  }

  var SUPABASE_URL = 'https://belwkmissywvtefueyxj.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_VY3fx5JdleQ0Tr9dTbY9Jw_FeWEM9yx';
  var client = null;
  try { if (window.supabase && window.supabase.createClient) client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY); } catch (e) { console.warn('Backend unavailable', e); }
  window.UBG_SUPABASE = client;

  var THEMES = {
    default: { name: 'Zen', bg: '#101010', bg2: '#181818', panel: '#202020', panel2: '#2b2b2b', text: '#e2e2e2', muted: '#a0a0a6', accent: '#0a84ff', accent2: '#c8c8ce' },
    ocean: { name: 'Zen Slate', bg: '#0d1013', bg2: '#15191d', panel: '#1c2126', panel2: '#262c32', text: '#e2e5e8', muted: '#9aa1a8', accent: '#0a84ff', accent2: '#c8ced4' },
    midnight: { name: 'Zen Night', bg: '#0b0b0e', bg2: '#121216', panel: '#191a1e', panel2: '#232428', text: '#dfe0e4', muted: '#97989e', accent: '#4c8dff', accent2: '#c4c6cc' },
    violet: { name: 'Zen Graphite', bg: '#101011', bg2: '#171719', panel: '#1f1f21', panel2: '#292a2c', text: '#e4e4e6', muted: '#9b9b9f', accent: '#0a84ff', accent2: '#c8c8ca' },
    emerald: { name: 'Zen Steel', bg: '#0f1112', bg2: '#161a1b', panel: '#1d2223', panel2: '#272d2e', text: '#e3e6e6', muted: '#9ba3a3', accent: '#0a84ff', accent2: '#c8cece' },
    sunset: { name: 'Zen Ash', bg: '#121212', bg2: '#191919', panel: '#212121', panel2: '#2c2c2c', text: '#e5e5e5', muted: '#a2a2a2', accent: '#0a84ff', accent2: '#cccccc' },
    rose: { name: 'Zen Smoke', bg: '#111112', bg2: '#18181a', panel: '#202022', panel2: '#2a2a2d', text: '#e3e3e5', muted: '#a0a0a4', accent: '#0a84ff', accent2: '#c9c9cd' },
    mono: { name: 'Zen Mono', bg: '#121215', bg2: '#1a1a1e', panel: '#25252a', panel2: '#323238', text: '#fafafa', muted: '#a1a1aa', accent: '#0a84ff', accent2: '#d4d4d8' }
  };

  var WALLPAPERS = {
    alpine: { name: 'Alpine valley' },
    'ubuntu-yaru': { name: 'Ubuntu', image: 'img/wallpapers/ubuntu-yaru.jpg' },
    'anime-gojo': { name: 'Gojo Satoru', image: 'img/wallpapers/anime-gojo.jpg' },
    'anime-naruto': { name: 'Hidden Leaf', image: 'img/wallpapers/anime-naruto.jpg' },
    'anime-tanjiro': { name: 'Demon Slayer', image: 'img/wallpapers/anime-tanjiro.jpg' },
    'anime-levi': { name: 'Survey Corps', image: 'img/wallpapers/anime-levi.jpg' },
    'anime-jiraiya': { name: 'Jiraiya', image: 'img/wallpapers/anime-jiraiya.jpg' },
    'motion-naruto': { name: 'Naruto (moving)' },
    'motion-gojo': { name: 'Gojo (moving)', video: 'img/wallpapers/gojo-motion.mp4', poster: 'img/wallpapers/gojo-motion-poster.jpg' },
    'motion-jarona': { name: 'Jarona (moving)' }
  };
  function luminance(hex) {
    var h = hex.replace('#', '');
    var c = [0, 2, 4].map(function (i) {
      var v = parseInt(h.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  var settings = {
    ramOpt: ls('stash_ram_opt', 'true') !== 'false',
    ultOpt: ls('stash_ult_opt', 'false') === 'true',
    theme: ls('stash_theme', 'default'),
    wallpaper: ls('stash_wallpaper', 'ubuntu-yaru'),
    tabName: ls('stash_tab_name', 'Abyss'),
    tabIcon: ls('stash_tab_icon', 'img/logo.png'),
    effects: ls('stash_effects', 'false') === 'true',
  };
  if (settings.tabName === 'UBGForever' || settings.tabName === 'Slipstream' || settings.tabName === 'Abyss') {
    settings.tabName = 'Abyss';
    lsSet('stash_tab_name', settings.tabName);
  }
  if (settings.tabIcon && settings.tabIcon.includes('abyss')) {
    settings.tabIcon = 'img/logo.png';
    lsSet('stash_tab_icon', settings.tabIcon);
  }

  function svgIcon(body) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' + body + '</svg>');
  }
  /* The icon choices offered by the Settings tab disguise card. Inline SVG
     keeps them working offline instead of depending on a favicon service. */
  var TAB_ICONS = [
    { name: 'Abyss', src: 'img/logo.png' },
    { name: 'Google Drive', src: svgIcon('<path d="M17.6 6h12.8l12.9 22.4H30.5z" fill="#0f9d58"/><path d="M17.6 6 4.7 28.4l6.4 11.2L24 17.2z" fill="#fbbc04"/><path d="M4.7 28.4h12.9l6.4 11.2H11.1z" fill="#4285f4"/>') },
    { name: 'Google Classroom', src: svgIcon('<rect x="4" y="4" width="40" height="40" rx="9" fill="#0f9d58"/><rect x="12" y="11" width="24" height="17" rx="2" fill="#f1f3f4"/><circle cx="24" cy="30" r="4" fill="#fbbc04"/><path d="M17 40c0-4 3-6.5 7-6.5s7 2.5 7 6.5z" fill="#fbbc04"/>') },
    { name: 'Google Docs', src: svgIcon('<path d="M11 4h17l9 9v31H11z" fill="#4285f4"/><path d="M28 4l9 9h-9z" fill="#a1c2fa"/><path d="M17 21h17M17 27h17M17 33h11" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>') },
    { name: 'Gmail', src: svgIcon('<rect x="4" y="10" width="40" height="28" rx="4" fill="#f1f3f4"/><path d="M6 13l18 13 18-13" fill="none" stroke="#ea4335" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>') }
  ];

  /* The tab disguise card paints the page title and favicon from these two
     settings; both are kept on this device so a reload keeps the disguise. */
  function applyTabDisguise() {
    document.title = settings.tabName || 'Abyss';
    var favicon = document.getElementById('site-favicon');
    if (favicon) favicon.setAttribute('href', settings.tabIcon || 'img/logo.png');
  }

  function saveTabName(value) {
    var name = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 40) || 'Abyss';
    settings.tabName = name;
    lsSet('stash_tab_name', name);
    applyTabDisguise();
    return name;
  }

  function setTabIcon(src) {
    if (!src) return;
    settings.tabIcon = src;
    lsSet('stash_tab_icon', src);
    applyTabDisguise();
  }

  function setSiteTheme(key, save) {
    if (!THEMES[key]) key = 'default';
    settings.theme = key;
    if (save !== false) lsSet('stash_theme', key);
    var t = THEMES[key], root = document.documentElement.style;
    root.setProperty('--bg', t.bg); root.setProperty('--bg2', t.bg2);
    root.setProperty('--panel', t.panel); root.setProperty('--panel2', t.panel2);
    root.setProperty('--text', t.text); root.setProperty('--muted', t.muted);
    root.setProperty('--accent', t.accent); root.setProperty('--accent2', t.accent2);
    root.setProperty('--on-accent', luminance(t.accent) > 0.38 ? '#000000' : '#ffffff');
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t.bg);
    $$('[data-theme-key]').forEach(function (el) { el.classList.toggle('on', el.getAttribute('data-theme-key') === key); });
    window.dispatchEvent(new CustomEvent('ubgtheme', { detail: key }));
  }

  function setWallpaper(key, save) {
    if (!WALLPAPERS[key]) key = 'ubuntu-yaru';
    settings.wallpaper = key;
    if (save !== false) lsSet('stash_wallpaper', key);
    var src = WALLPAPERS[key].image;
    if (src) {

      var abs = src;
      try { abs = new URL(src, document.baseURI).href; } catch (e) {}
      document.body.style.setProperty('--custom-bg-image', 'url("' + abs.replace(/"/g, '\\"') + '")');
    } else {
      document.body.style.removeProperty('--custom-bg-image');
    }
    document.body.classList.toggle('wallpaper-photo', !!src);
    document.body.setAttribute('data-wallpaper', key);

    var video = document.querySelector('.app-bg-video');
    if (video) {
      var videoSrc = WALLPAPERS[key].video;
      if (videoSrc) {
        try { videoSrc = new URL(videoSrc, document.baseURI).href; } catch (e) {}
        if (video.getAttribute('src') !== videoSrc) {
          video.src = videoSrc;
          video.load();
        }
        var poster = WALLPAPERS[key].poster;
        if (poster) {
          try { video.poster = new URL(poster, document.baseURI).href; } catch (e) {}
        }
        var playing = video.play();
        if (playing && playing.catch) playing.catch(function () {});
      } else {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    }
    $$('[data-wallpaper-key]').forEach(function (el) {
      var selected = el.getAttribute('data-wallpaper-key') === key;
      el.classList.toggle('on', selected);
      el.setAttribute('aria-pressed', String(selected));
    });
    window.dispatchEvent(new CustomEvent('ubgwallpaper', { detail: key }));
  }

  var playSeconds = parseInt(ls('stash_playtime_seconds', '0'), 10) || 0;
  function paintPlaytime() {
    var el = document.getElementById('total-playtime-counter');
    if (el) el.textContent = Math.floor(playSeconds / 60) + 'm ' + (playSeconds % 60) + 's';
  }
  setInterval(function () { playSeconds++; lsSet('stash_playtime_seconds', String(playSeconds)); paintPlaytime(); }, 1000);

  function tick() {
    var el = document.getElementById('clock'); if (!el) return;
    el.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  setInterval(tick, 15000);

  window.UBG = { settings: settings, themes: THEMES, wallpapers: WALLPAPERS, tabIcons: TAB_ICONS, setSiteTheme: setSiteTheme, setWallpaper: setWallpaper, saveTabName: saveTabName, setTabIcon: setTabIcon, paintPlaytime: paintPlaytime, tick: tick, fetchWithTimeout: fetchWithTimeout, iconFallback: iconFallback };

  setSiteTheme(settings.theme, false);
  setWallpaper(settings.wallpaper, false);

  document.body.setAttribute('data-layout', 'os');
  window.dispatchEvent(new CustomEvent('ubglayout', { detail: 'os' }));
  applyTabDisguise();
  document.addEventListener('DOMContentLoaded', function () { tick(); paintPlaytime(); });

  window.enterUBGMain = function () {
    document.body.classList.remove('landing');
    document.getElementById('shell').inert = false;
    applyTabDisguise();
    window.scrollTo(0, 0);
    window.dispatchEvent(new CustomEvent('ubgenter'));
    var heading = document.querySelector('.view:not([hidden]) h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  };
})();
