/* Arcade games UI: renders a grid of proxied games and launches them in an
 * iframe using the engine controller, with backup URL fallback.
 */
import { openGameWithFallback } from './arcade-engine.mjs';

const GRID_ID = 'arcade-grid';
const FRAME_ID = 'arcade-frame';
const STATUS_ID = 'arcade-status';
const GAMES_WRAPPER_ID = 'arcade-games';
const TITLE_ID = 'arcade-title';

let games = [];
let currentFrameUrl = null;

const ArcadeGames = {
  games: [],

  async loadCatalog() {
    const all = [];
    const collect = (data) => {
      const entries = data && Array.isArray(data.games) ? data.games : [];
      // The catalog lists one or more URLs per game under `engine`; entries
      // that only carry `urls` were previously dropped, leaving the grid empty.
      all.push(...entries.filter(g => g.engine && (g.engine.url || (g.engine.urls || []).length)));
    };
    if (window.__ABYSS_ARCADE_GAMES__) {
      // The downloaded single-file edition bakes the catalog into <head>.
      collect(window.__ABYSS_ARCADE_GAMES__);
      this.games = all;
      return this.games;
    }
    try {
      // Resolve through APP_ENV so this works from a null origin too (the
      // JSON catalog is fetched from the remote backend in standalone mode).
      const E = window.AbyssEnv;
      const url = E && E.net && E.net.url ? E.net.url('/games/arcade-games.json') : '/games/arcade-games.json';
      const opts = E && E.net && E.net.fetch ? {} : { cache: 'no-cache' };
      const f = E && E.net && E.net.fetch ? E.net.fetch(url, opts) : fetch(url, { cache: 'no-cache' });
      const res = await f;
      collect(await res.json());
    } catch (e) {
      console.warn('[Arcade] Could not load arcade-games.json:', e.message);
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
      grid.innerHTML = '<div class="arcade-empty">No arcade games configured. Add games to games/arcade-games.json.</div>';
      return;
    }
    grid.innerHTML = this.games.map(g => `
      <button class="arcade-tile" type="button" data-id="${escapeHtml(g.id)}" data-name="${escapeHtml(g.name || g.id)}" data-urls="${escapeHtml(JSON.stringify(g.engine.urls || [g.engine.url]))}" aria-label="Play ${escapeHtml(g.name || g.id)}">
        <span class="arcade-tile-cover">${g.cover ? '<img src="' + escapeHtml(g.cover) + '" alt="" loading="lazy" decoding="async">' : '<span class="arcade-mono">' + escapeHtml((g.name || g.id).replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()) + '</span>'}</span>
        <span class="arcade-tile-name">${escapeHtml(g.name || g.id)}</span>
      </button>
    `).join('');
    grid.querySelectorAll('.arcade-tile').forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-id');
        const name = btn.getAttribute('data-name');
        const urls = JSON.parse(btn.getAttribute('data-urls'));
        ArcadeGames.launch(id, urls, name);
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
    if (title) title.textContent = name || 'Arcade Game';
    if (status) status.textContent = 'Launching…';
    frame.hidden = true;
    currentFrameUrl = urls[0] || null;
    openGameWithFallback(frame, urls).then(() => {
      frame.hidden = false;
      if (status) status.textContent = '';
      // Use hash assignment (works identically on https:// and file:// / data:).
      try { location.hash = '#arcade/' + encodeURIComponent(id); } catch {}
    }).catch((err) => {
      if (status) status.textContent = 'Launch failed: ' + err.message;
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
    try { location.hash = '#arcade'; } catch {}
  },

  reload() {
    if (currentFrameUrl) {
      const frame = document.getElementById(FRAME_ID);
      const status = document.getElementById(STATUS_ID);
      if (status) status.textContent = 'Reloading…';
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
    const req = frame.requestFullscreen || frame.webkitRequestFullscreen || frame.mozRequestFullScreen || frame.msRequestFullscreen;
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
window.UBGArcade = ArcadeGames;

ArcadeGames.init = function () {
  const back = document.getElementById('arcade-back');
  const reload = document.getElementById('arcade-reload');
  const newtab = document.getElementById('arcade-newtab');
  const full = document.getElementById('arcade-full');
  if (back) back.onclick = () => {
    ArcadeGames.exit();
    try { location.hash = '#games'; } catch {}
    if (window.showView) window.showView('v-games');
  };
  if (reload) reload.onclick = () => ArcadeGames.reload();
  if (newtab) newtab.onclick = () => ArcadeGames.newTab();
  if (full) full.onclick = () => ArcadeGames.fullscreen();
};

export default ArcadeGames;
