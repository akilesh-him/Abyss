/* UBGForever core: shared helpers, theme + settings, backend client, tab disguise. */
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
    // Route through the dual-mode safe storage (AbyssEnv) so file://, data:
    // and about:blank fall back to memory instead of throwing SecurityError.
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

  /* ---------- backend (apps catalogue) ---------- */
  var SUPABASE_URL = 'https://belwkmissywvtefueyxj.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_VY3fx5JdleQ0Tr9dTbY9Jw_FeWEM9yx';
  var client = null;
  try { if (window.supabase && window.supabase.createClient) client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY); } catch (e) { console.warn('Backend unavailable', e); }
  window.UBG_SUPABASE = client;

  /* ---------- themes ---------- */
  var THEMES = {
    default:  { name: 'Abyss', bg: '#120f16', bg2: '#181420', panel: '#221d2c', panel2: '#2e273b', text: '#f6f4f8', muted: '#b0a6c0', accent: '#a68369', accent2: '#9fb0e0' },
    ocean:    { name: 'Ocean',    bg: '#0d1316', bg2: '#141d21', panel: '#1c292e', panel2: '#25353c', text: '#f1f5f6', muted: '#9aaeb2', accent: '#a68369', accent2: '#9fb0e0' },
    midnight: { name: 'Midnight', bg: '#100e18', bg2: '#181522', panel: '#242033', panel2: '#302943', text: '#f4f5ff', muted: '#a59ec4', accent: '#a68369', accent2: '#9fb0e0' },
    violet:   { name: 'Violet',   bg: '#140f1a', bg2: '#1e1628', panel: '#2b213b', panel2: '#392d4f', text: '#faf5ff', muted: '#b2a1c8', accent: '#a68369', accent2: '#9fb0e0' },
    emerald:  { name: 'Emerald',  bg: '#0e1613', bg2: '#15221c', panel: '#1f332a', panel2: '#2a443a', text: '#f0fff8', muted: '#9ab8ab', accent: '#a68369', accent2: '#9fb0e0' },
    sunset:   { name: 'Sunset',   bg: '#18110f', bg2: '#221916', panel: '#302420', panel2: '#3f302b', text: '#fff8f2', muted: '#c0afa8', accent: '#a68369', accent2: '#9fb0e0' },
    rose:     { name: 'Rose',     bg: '#180f14', bg2: '#22151c', panel: '#302029', panel2: '#3f2b38', text: '#fff6fa', muted: '#c0aab6', accent: '#a68369', accent2: '#9fb0e0' },
    mono:     { name: 'Mono',     bg: '#121215', bg2: '#1a1a1e', panel: '#25252a', panel2: '#323238', text: '#fafafa', muted: '#a1a1aa', accent: '#a68369', accent2: '#9fb0e0' }
  };
  var WALLPAPERS = {
    thundercloud: { name: 'Thundercloud' },
    plain: { name: 'Plain' },
    aurora: { name: 'Aurora' },
    sunset: { name: 'Sunset' },
    ocean: { name: 'Ocean' },
    starlight: { name: 'Starlight' },
    grid: { name: 'Grid' },
    custom: { name: 'Custom' }
  };
  var LAYOUTS = {
    desktop: { name: 'Desktop' },
    os: { name: 'Windows desktop' },
    games: { name: 'Games only' },
    proxy: { name: 'Proxy only' }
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
    wallpaper: ls('stash_wallpaper', 'thundercloud'),
    customWallpaper: ls('stash_custom_wallpaper', ''),
    layout: ls('stash_layout', 'desktop'),
    tabName: ls('stash_tab_name', 'Abyss'),
    tabIcon: ls('stash_tab_icon', 'img/logo.png'),
  };
  if (settings.tabName === 'UBGForever' || settings.tabName === 'Slipstream' || settings.tabName === 'Abyss') {
    settings.tabName = 'Abyss';
    lsSet('stash_tab_name', settings.tabName);
  }
  if (settings.tabIcon && settings.tabIcon.includes('abyss')) {
    settings.tabIcon = 'img/logo.png';
    lsSet('stash_tab_icon', settings.tabIcon);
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

  function setWallpaper(key, save, customUrl) {
    if (!WALLPAPERS[key]) key = 'plain';
    settings.wallpaper = key;
    if (save !== false) lsSet('stash_wallpaper', key);
    if (key === 'custom') {
      var src = customUrl || settings.customWallpaper || ls('stash_custom_wallpaper', '');
      if (src) {
        settings.customWallpaper = src;
        if (save !== false) lsSet('stash_custom_wallpaper', src);
        document.body.style.setProperty('--custom-bg-image', 'url("' + src.replace(/"/g, '\\"') + '")');
      }
    } else {
      document.body.style.removeProperty('--custom-bg-image');
    }
    document.body.setAttribute('data-wallpaper', key);
    $$('[data-wallpaper-key]').forEach(function (el) {
      var selected = el.getAttribute('data-wallpaper-key') === key;
      el.classList.toggle('on', selected);
      el.setAttribute('aria-pressed', String(selected));
    });
    window.dispatchEvent(new CustomEvent('ubgwallpaper', { detail: key }));
  }

  function setLayout(key, save) {
    if (!LAYOUTS[key]) key = 'desktop';
    settings.layout = key;
    if (save !== false) lsSet('stash_layout', key);
    document.body.setAttribute('data-layout', key);
    window.dispatchEvent(new CustomEvent('ubglayout', { detail: key }));
  }

  /* ---------- time on site ---------- */
  var playSeconds = parseInt(ls('stash_playtime_seconds', '0'), 10) || 0;
  function paintPlaytime() {
    var el = document.getElementById('total-playtime-counter');
    if (el) el.textContent = Math.floor(playSeconds / 60) + 'm ' + (playSeconds % 60) + 's';
  }
  setInterval(function () { playSeconds++; lsSet('stash_playtime_seconds', String(playSeconds)); paintPlaytime(); }, 1000);

  /* ---------- clock ---------- */
  function tick() {
    var el = document.getElementById('clock'); if (!el) return;
    el.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  setInterval(tick, 15000);

  window.UBG = { settings: settings, themes: THEMES, wallpapers: WALLPAPERS, layouts: LAYOUTS, setSiteTheme: setSiteTheme, setWallpaper: setWallpaper, setLayout: setLayout, paintPlaytime: paintPlaytime, tick: tick };

  setSiteTheme(settings.theme, false);
  setWallpaper(settings.wallpaper, false);
  setLayout(settings.layout, false);
  if (settings.tabName) { document.title = settings.tabName; }
  document.addEventListener('DOMContentLoaded', function () { tick(); paintPlaytime(); });

  window.enterUBGMain = function () {
    document.body.classList.remove('landing');
    document.getElementById('shell').inert = false;
    document.title = settings.tabName || 'Abyss';
    window.scrollTo(0, 0);
    window.dispatchEvent(new CustomEvent('ubgenter'));
    var heading = document.querySelector('.view:not([hidden]) h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  };
})();
