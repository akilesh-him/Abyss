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
  function ls(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } }
  function lsSet(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }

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
    default:  { name: 'Tardigrade', bg: '#120f16', bg2: '#181420', panel: '#221d2c', panel2: '#2e273b', text: '#f6f4f8', muted: '#b0a6c0', accent: '#a68369', accent2: '#9fb0e0' },
    ocean:    { name: 'Ocean',    bg: '#0d1316', bg2: '#141d21', panel: '#1c292e', panel2: '#25353c', text: '#f1f5f6', muted: '#9aaeb2', accent: '#a68369', accent2: '#9fb0e0' },
    midnight: { name: 'Midnight', bg: '#100e18', bg2: '#181522', panel: '#242033', panel2: '#302943', text: '#f4f5ff', muted: '#a59ec4', accent: '#a68369', accent2: '#9fb0e0' },
    violet:   { name: 'Violet',   bg: '#140f1a', bg2: '#1e1628', panel: '#2b213b', panel2: '#392d4f', text: '#faf5ff', muted: '#b2a1c8', accent: '#a68369', accent2: '#9fb0e0' },
    emerald:  { name: 'Emerald',  bg: '#0e1613', bg2: '#15221c', panel: '#1f332a', panel2: '#2a443a', text: '#f0fff8', muted: '#9ab8ab', accent: '#a68369', accent2: '#9fb0e0' },
    sunset:   { name: 'Sunset',   bg: '#18110f', bg2: '#221916', panel: '#302420', panel2: '#3f302b', text: '#fff8f2', muted: '#c0afa8', accent: '#a68369', accent2: '#9fb0e0' },
    rose:     { name: 'Rose',     bg: '#180f14', bg2: '#22151c', panel: '#302029', panel2: '#3f2b38', text: '#fff6fa', muted: '#c0aab6', accent: '#a68369', accent2: '#9fb0e0' },
    mono:     { name: 'Mono',     bg: '#121215', bg2: '#1a1a1e', panel: '#25252a', panel2: '#323238', text: '#fafafa', muted: '#a1a1aa', accent: '#a68369', accent2: '#9fb0e0' }
  };
  var WALLPAPERS = {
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
    wallpaper: ls('stash_wallpaper', 'plain'),
    customWallpaper: ls('stash_custom_wallpaper', ''),
    layout: ls('stash_layout', 'desktop'),
    tabName: ls('stash_tab_name', 'Tardigrade'),
    tabIcon: ls('stash_tab_icon', 'img/tardigrade-favicon.png'),
    panicKey: ls('stash_panic_key', 'F1'),
    panicUrl: ls('stash_panic_url', 'https://classroom.google.com'),
    panicMode: ls('stash_panic_mode', 'mask'),
    panicEnabled: ls('stash_panic_enabled', 'true') === 'true'
  };
  // Normalize legacy redirect settings to the built-in visual Classroom mock.
  if (settings.panicMode !== 'mask') {
    settings.panicMode = 'mask';
    lsSet('stash_panic_mode', 'mask');
  }
  if (settings.tabName === 'UBGForever' || settings.tabName === 'Slipstream') {
    settings.tabName = 'Tardigrade';
    lsSet('stash_tab_name', settings.tabName);
  }
  if (settings.tabIcon === 'img/tardigrade-icon.svg' || settings.tabIcon === 'img/tardigrade-logo.png' || settings.tabIcon === 'img/slipstream.png' || settings.tabIcon === 'img/tardigrade.webp' || settings.tabIcon === 'img/tardigrade.svg') {
    settings.tabIcon = 'img/tardigrade-favicon.png';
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

  var ICONS = [
    ['Classroom', 'img/disguises/classroom.svg'],
    ['Docs', 'img/disguises/docs.svg'],
    ['IXL', 'img/disguises/ixl.svg'],
    ['PowerSchool', 'img/disguises/powerschool.svg'],
    ['Tardigrade', 'img/tardigrade-favicon.png']
  ];
  if (!ICONS.some(function (i) { return i[1] === settings.tabIcon; })) settings.tabIcon = 'img/tardigrade-favicon.png';

  var TAB_PRESETS = [
    { id: 'classroom', name: 'Google Classroom', title: 'Classes', icon: 'img/disguises/classroom.svg' },
    { id: 'docs', name: 'Google Docs', title: 'Google Docs', icon: 'img/disguises/docs.svg' },
    { id: 'drive', name: 'Google Drive', title: 'My Drive - Google Drive', icon: 'https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png' },
    { id: 'canvas', name: 'Canvas LMS', title: 'Dashboard', icon: 'https://du11hjcvx0uqb.cloudfront.net/dist/images/favicon-e10d657a73.ico' },
    { id: 'schoology', name: 'Schoology', title: 'Home | Schoology', icon: 'https://asset-cdn.schoology.com/sites/all/themes/schoology_theme/favicon.ico' },
    { id: 'powerschool', name: 'PowerSchool', title: 'PowerSchool Sign In', icon: 'img/disguises/powerschool.svg' },
    { id: 'ixl', name: 'IXL', title: 'IXL | Dashboard', icon: 'img/disguises/ixl.svg' },
    { id: 'khan', name: 'Khan Academy', title: 'Dashboard | Khan Academy', icon: 'https://www.khanacademy.org/favicon.ico' },
    { id: 'wikipedia', name: 'Wikipedia', title: 'Wikipedia, the free encyclopedia', icon: 'img/apps/wikipedia.svg' },
    { id: 'tardigrade', name: 'Reset (Tardigrade)', title: 'Tardigrade', icon: 'img/tardigrade-favicon.png' }
  ];

  function setTabIcon(url, save) {
    settings.tabIcon = url;
    if (save !== false) lsSet('stash_tab_icon', url);
    var f = document.getElementById('site-favicon'); if (f) f.href = url;
    $$('.icon-pick').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-icon') === url); });
  }
  function saveTabName(name) {
    var v = String(name || '').trim();
    if (!v) v = 'Tardigrade';
    settings.tabName = v;
    lsSet('stash_tab_name', v);
    document.title = v;
    var el = document.getElementById('site-tab-title'); if (el) el.textContent = v;
  }
  function applyTabPreset(presetId) {
    var p = TAB_PRESETS.find(function (x) { return x.id === presetId; });
    if (!p) return;
    saveTabName(p.title);
    setTabIcon(p.icon, true);
    toast('Tab cloaked as ' + p.name);
  }

  /* ---------- panic & stealth ---------- */
  function triggerPanic() {
    var mode = settings.panicMode || 'mask';
    var url = settings.panicUrl || 'https://classroom.google.com';
    if (mode === 'redirect') {
      window.location.href = url;
      return;
    }
    toggleStealthMask();
  }

  function toggleStealthMask(show) {
    var mask = document.getElementById('gc-stealth-mask');
    if (!mask) return;
    var visible = typeof show === 'boolean' ? show : mask.hidden;
    mask.hidden = !visible;
    if (visible) {
      document.title = 'Classes';
      var f = document.getElementById('site-favicon');
      if (f) f.href = 'img/disguises/classroom.svg?v=3';
    } else {
      document.title = settings.tabName || 'Tardigrade';
      setTabIcon(settings.tabIcon, false);
    }
  }

  function openAboutBlank() {
    var win = window.open('about:blank', '_blank');
    if (!win) {
      toast('Popups blocked! Please allow popups for about:blank stealth.');
      return;
    }
    var doc = win.document;
    doc.open();
    doc.write('<!DOCTYPE html><html><head><title>Google Classroom</title><link rel="icon" href="' + location.origin + '/img/disguises/classroom.svg"><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000}iframe{width:100%;height:100%;border:none}</style></head><body><iframe src="' + location.href + '"></iframe></body></html>');
    doc.close();
    var dest = settings.panicUrl || 'https://classroom.google.com';
    window.location.href = dest;
  }

  function setPanicKey(key) {
    settings.panicKey = key;
    lsSet('stash_panic_key', key);
  }
  function setPanicUrl(url) {
    settings.panicUrl = url;
    lsSet('stash_panic_url', url);
  }
  function setPanicMode(mode) {
    settings.panicMode = 'mask';
    lsSet('stash_panic_mode', 'mask');
  }
  var panicHandlers = { mouseleave: null, blur: null, visibilitychange: null, focus: null, mouseenter: null, focusout: null, hasFocusCheck: null };
  function attachPanicTriggers() {
    if (!settings.panicEnabled) return;
    function autoPanic() {
      if (!settings.panicEnabled) return;
      var mask = document.getElementById('gc-stealth-mask');
      if (mask && !mask.hidden) return;
      triggerPanic();
    }
    function autoRestore() {
      if (!settings.panicEnabled) return;
      var mask = document.getElementById('gc-stealth-mask');
      if (mask && !mask.hidden) toggleStealthMask(false);
    }
    panicHandlers.mouseleave = autoPanic;
    panicHandlers.blur = autoPanic;
    panicHandlers.visibilitychange = function () {
      if (document.visibilityState === 'hidden') autoPanic();
      else if (document.visibilityState === 'visible') autoRestore();
    };
    panicHandlers.focus = autoRestore;
    panicHandlers.mouseenter = autoRestore;
    // Detect focus leaving document (browser chrome, address bar, etc)
    panicHandlers.focusout = function (e) {
      if (!document.hasFocus() || e.relatedTarget === null) {
        autoPanic();
      }
    };
    // Polling fallback for cases where blur doesn't fire
    panicHandlers.hasFocusCheck = setInterval(function () {
      if (!document.hasFocus()) {
        var mask = document.getElementById('gc-stealth-mask');
        if (mask && mask.hidden) autoPanic();
      }
    }, 500);
    document.addEventListener('mouseleave', panicHandlers.mouseleave);
    window.addEventListener('blur', panicHandlers.blur);
    document.addEventListener('visibilitychange', panicHandlers.visibilitychange);
    window.addEventListener('focus', panicHandlers.focus);
    document.addEventListener('mouseenter', panicHandlers.mouseenter);
    document.addEventListener('focusout', panicHandlers.focusout);
  }
  function detachPanicTriggers() {
    if (panicHandlers.mouseleave) document.removeEventListener('mouseleave', panicHandlers.mouseleave);
    if (panicHandlers.blur) window.removeEventListener('blur', panicHandlers.blur);
    if (panicHandlers.visibilitychange) document.removeEventListener('visibilitychange', panicHandlers.visibilitychange);
    if (panicHandlers.focus) window.removeEventListener('focus', panicHandlers.focus);
    if (panicHandlers.mouseenter) document.removeEventListener('mouseenter', panicHandlers.mouseenter);
    if (panicHandlers.focusout) document.removeEventListener('focusout', panicHandlers.focusout);
    if (panicHandlers.hasFocusCheck) clearInterval(panicHandlers.hasFocusCheck);
    panicHandlers.mouseleave = panicHandlers.blur = panicHandlers.visibilitychange = panicHandlers.focus = panicHandlers.mouseenter = panicHandlers.focusout = panicHandlers.hasFocusCheck = null;
  }
  function setPanicEnabled(enabled) {
    settings.panicEnabled = !!enabled;
    lsSet('stash_panic_enabled', String(!!enabled));
    if (enabled) attachPanicTriggers(); else detachPanicTriggers();
  }

  document.addEventListener('keydown', function (e) {
    if (!settings.panicEnabled) return;
    var tag = (e.target || {}).tagName || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.target?.isContentEditable) return;
    var activeKey = settings.panicKey || 'F1';
    var isMatch = false;
    if (activeKey === '`') {
      isMatch = e.key === '`' || e.code === 'Backquote';
    } else if (activeKey === 'Escape' || activeKey === 'Esc') {
      isMatch = e.key === 'Escape';
    } else {
      isMatch = e.key.toLowerCase() === activeKey.toLowerCase();
    }
    if (isMatch) {
      e.preventDefault();
      triggerPanic();
    }
  });
  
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

  window.UBG = { settings: settings, themes: THEMES, wallpapers: WALLPAPERS, layouts: LAYOUTS, icons: ICONS, tabPresets: TAB_PRESETS, applyTabPreset: applyTabPreset, setSiteTheme: setSiteTheme, setWallpaper: setWallpaper, setLayout: setLayout, setTabIcon: setTabIcon, saveTabName: saveTabName, triggerPanic: triggerPanic, toggleStealthMask: toggleStealthMask, openAboutBlank: openAboutBlank, setPanicKey: setPanicKey, setPanicUrl: setPanicUrl, setPanicMode: setPanicMode, setPanicEnabled: setPanicEnabled, attachPanicTriggers: attachPanicTriggers, detachPanicTriggers: detachPanicTriggers, paintPlaytime: paintPlaytime, tick: tick };

  setSiteTheme(settings.theme, false);
  setWallpaper(settings.wallpaper, false);
  setLayout(settings.layout, false);
  setTabIcon(settings.tabIcon, false);
  if (settings.tabName) { document.title = settings.tabName; }
  if (settings.panicEnabled) attachPanicTriggers();
  document.addEventListener('DOMContentLoaded', function () { tick(); paintPlaytime(); });

  window.enterUBGMain = function () {
    document.body.classList.remove('landing');
    document.getElementById('shell').inert = false;
    document.title = settings.tabName;
    setTabIcon(settings.tabIcon, false);
    window.scrollTo(0, 0);
    window.dispatchEvent(new CustomEvent('ubgenter'));
    var heading = document.querySelector('.view:not([hidden]) h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  };
})();
