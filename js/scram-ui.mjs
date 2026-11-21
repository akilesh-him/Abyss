/* Scramjet games UI: renders a grid of scramjet-proxied games and launches them
 * in an iframe using the scramjet controller (Singularity-v2 technique) with
 * backup URL fallback.
 */
import { openGameWithFallback, warmUp } from './scram-game.mjs';

const GRID_ID = 'scram-grid';
const FRAME_ID = 'scram-frame';
const STATUS_ID = 'scram-status';
const GAMES_WRAPPER_ID = 'scram-games';
const TITLE_ID = 'scram-title';

let games = [];
let currentFrameUrl = null;

const SCramGames = {
  games: [],

  async loadCatalog() {
    const all = [];
    try {
      // Resolve through APP_ENV so this works from a null origin too (the
      // JSON catalog is fetched from the remote backend in standalone mode).
      const E = window.AbyssEnv;
      const url = E && E.net && E.net.url ? E.net.url('/js/scram-games.json') : '/js/scram-games.json';
      const opts = E && E.net && E.net.fetch ? {} : { cache: 'no-cache' };
      const f = E && E.net && E.net.fetch ? E.net.fetch(url, opts) : fetch(url, { cache: 'no-cache' });
      const res = await f;
      const data = await res.json();
      const fromScram = Array.isArray(data.games) ? data.games : [];
      all.push(...fromScram.filter(g => g.scramjet && g.scramjet.url));
    } catch (e) {
      console.warn('[Scramjet] Could not load scram-games.json:', e.message);
    }
    this.games = all;
    return this.games;
  },

  renderGrid() {
    const grid = document.getElementById(GRID_ID);
    const wrapper = document.getElementById(GAMES_WRAPPER_ID);
    if (!grid || !wrapper) return;
    wrapper.hidden = false;
    if (!this.games.length) {
      grid.innerHTML = '<div class="scram-empty">No scramjet games configured. Add games to js/scram-games.json.</div>';
      return;
    }
    grid.innerHTML = this.games.map(g => `
      <button class="scram-tile" type="button" data-id="${escapeHtml(g.id)}" data-name="${escapeHtml(g.name || g.id)}" data-urls="${escapeHtml(JSON.stringify(g.scramjet.urls || [g.scramjet.url]))}" aria-label="Play ${escapeHtml(g.name || g.id)}">
        <span class="scram-tile-cover">${g.cover ? '<img src="' + escapeHtml(g.cover) + '" alt="" loading="lazy" decoding="async">' : '<span class="scram-mono">' + escapeHtml((g.name || g.id).replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()) + '</span>'}</span>
        <span class="scram-tile-name">${escapeHtml(g.name || g.id)}</span>
      </button>
    `).join('');
    grid.querySelectorAll('.scram-tile').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-id');
        const name = btn.getAttribute('data-name');
        const urls = JSON.parse(btn.getAttribute('data-urls'));
        SCramGames.launch(id, urls, name);
      };
    });
  },

  launch(id, urls, name) {
    const frame = document.getElementById(FRAME_ID);
    const status = document.getElementById(STATUS_ID);
    const title = document.getElementById(TITLE_ID);
    const wrapper = document.getElementById(GAMES_WRAPPER_ID);
    if (!frame) return;
    wrapper.hidden = false;
    if (title) title.textContent = name || 'Scramjet Game';
    if (status) status.textContent = 'Launching via scramjet proxyâ€¦';
    frame.hidden = true;
    currentFrameUrl = urls[0] || null;
    openGameWithFallback(frame, urls).then(() => {
      frame.hidden = false;
      if (status) status.textContent = '';
      // Use hash assignment (works identically on https:// and file:// / data:).
      try { location.hash = '#scram/' + encodeURIComponent(id); } catch {}
    }).catch((err) => {
      if (status) status.textContent = 'Scramjet launch failed: ' + err.message;
      frame.hidden = false;
    });
  },

  exit() {
    const wrapper = document.getElementById(GAMES_WRAPPER_ID);
    const frame = document.getElementById(FRAME_ID);
    const status = document.getElementById(STATUS_ID);
    if (wrapper) wrapper.hidden = true;
    if (frame) { frame.hidden = true; frame.src = 'about:blank'; }
    if (status) status.textContent = '';
    currentFrameUrl = null;
    try { location.hash = '#scram'; } catch {}
  },

  reload() {
    if (currentFrameUrl) {
      const frame = document.getElementById(FRAME_ID);
      const status = document.getElementById(STATUS_ID);
      if (status) status.textContent = 'Reloadingâ€¦';
      frame.hidden = true;
      openGameWithFallback(frame, [currentFrameUrl]).then(() => {
        frame.hidden = false;
        if (status) status.textContent = '';
      }).catch((err) => {
        if (status) status.textContent = 'Reload failed: ' + err.message;
        frame.hidden = false;
      });
    }
  },

  fullscreen() {
    const frame = document.getElementById(FRAME_ID);
    if (!frame) return;
    const req = frame.requestFullscreen || frame.webkitRequestFullscreen || frame.mozRequestFullscreen || frame.msRequestFullscreen;
    if (req) req.call(frame);
  },

  newTab() {
    if (currentFrameUrl) window.open(currentFrameUrl, '_blank', 'noopener');
  },
};

function escapeHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c];
  });
}

// Expose globally for app.js
window.UBGScram = SCramGames;

SCramGames.init = function () {
  const back = document.getElementById('scram-back');
  const reload = document.getElementById('scram-reload');
  const newtab = document.getElementById('scram-newtab');
  const full = document.getElementById('scram-full');
  if (back) back.onclick = () => {
    SCramGames.exit();
    try { location.hash = '#games'; } catch {}
    if (window.showView) window.showView('v-games');
  };
  if (reload) reload.onclick = () => SCramGames.reload();
  if (newtab) newtab.onclick = () => SCramGames.newTab();
  if (full) full.onclick = () => SCramGames.fullscreen();
};

// Auto-warm the scramjet engine on load
warmUp();

export default SCramGames;
