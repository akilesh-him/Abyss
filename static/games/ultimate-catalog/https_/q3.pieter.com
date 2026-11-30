<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="theme-color" content="#101010"/>
<meta name="color-scheme" content="dark"/>
<title>Quake III Online - q3.pieter.com (Non-commercial and unofficial)</title>
<meta name="description" content="Play Quake III Arena in your browser at q3.pieter.com."/>
<meta name="application-name" content="Q3JS"/>
<meta name="keywords" content="Quake 3,Quake III Arena,browser game,webassembly game,FPS,arena shooter,Q3JS,multiplayer browser game,ioquake3,retro FPS"/>
<meta name="category" content="Gaming"/>
<link rel="canonical" href="https://q3.pieter.com/"/>
<meta name="format-detection" content="telephone=no, address=no, email=no"/>
<meta property="og:title" content="Quake III Online in Your Browser"/>
<meta property="og:description" content="Play Quake III Arena in your browser at q3.pieter.com."/>
<meta property="og:url" content="https://q3.pieter.com/"/>
<meta property="og:site_name" content="Q3JS"/>
<meta property="og:locale" content="en_US"/>
<meta property="og:image" content="https://q3.pieter.com/assets/og.jpg"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta property="og:image:alt" content="Q3JS - Play Quake III Arena in your browser"/>
<meta property="og:type" content="website"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="Quake III Online in Your Browser"/>
<meta name="twitter:description" content="Play Quake III Arena in your browser at q3.pieter.com."/>
<meta name="twitter:image" content="https://q3.pieter.com/assets/og.jpg"/>
<link rel="icon" href="/favicon.ico" sizes="64x64" type="image/x-icon"/>
<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: "Courier New", monospace;
  background: #000;
  color: #fff;
  isolation: isolate;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
.bg-map {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
}
.bg-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(3px) brightness(0.5);
}
main {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  width: 100%;
}
.container {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  width: 20rem;
}
.logo { width: 12rem; margin-bottom: 0.5rem; }
.fullscreen-hint { font-size: 0.7rem; color: rgba(255,255,255,0.3); margin-top: 0.25rem; }
.spectate-preview { width: 100%; max-width: 480px; aspect-ratio: 16/9; margin: 0.75rem auto; border-radius: 8px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1); }
.spectate-preview iframe { width: 100%; height: 100%; border: none; }
h1 {
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  font-size: 1.875rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  text-align: center;
  margin-bottom: 0.5rem;
  font-weight: normal;
}
.input-row { display: flex; gap: 0.5rem; width: 100%; }
.name-input {
  flex: 1;
  padding: 0.5rem 0.75rem;
  background: rgba(0,0,0,0.5);
  border: 1px solid #333;
  border-radius: 0.25rem;
  color: #fff;
  font-size: 0.875rem;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  outline: none;
}
.name-input:focus { box-shadow: 0 0 0 1px rgba(255,255,255,0.3); }
.name-input::placeholder { color: #888; text-transform: uppercase; }
.play-btn {
  padding: 0.5rem 1rem;
  background: #fff;
  color: #000;
  font-weight: bold;
  border: none;
  border-radius: 0.25rem;
  cursor: pointer;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: 0.875rem;
  transition: background 0.15s;
}
.play-btn:hover { background: rgba(255,255,255,0.9); }
.players { width: 100%; text-align: center; margin-top: 0.25rem; }
.players-title {
  font-size: 0.75rem;
  color: #a1a1aa;
  margin-bottom: 0.25rem;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
}
.players-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  justify-content: center;
}
.player-tag {
  font-size: 0.75rem;
  padding: 0.125rem 0.5rem;
  border-radius: 0.25rem;
  font-family: "Courier New", monospace;
}
.player-tag.active { color: #4ade80; background: rgba(74,222,128,0.1); }
.player-tag.bot { color: rgba(96,165,250,0.7); background: rgba(96,165,250,0.1); }
.daily-match { width: 100%; margin-top: 0.75rem; text-align: center; }
.daily-title {
  font-size: 0.75rem;
  color: #a1a1aa;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-weight: bold;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
}
.daily-timer {
  font-size: 1.125rem;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-family: "Courier New", monospace;
  color: #fff;
}
.daily-live {
  font-size: 1.125rem;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  color: #4ade80;
  animation: pulse 2s cubic-bezier(0.4,0,0.6,1) infinite;
}
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }
.daily-notify-hint { font-size: 0.75rem; color: #a1a1aa; margin-top: 0.125rem; }
.notify-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  margin-top: 0.75rem;
  padding: 0.5rem 1rem;
  transition: all 0.15s;
  text-align: center;
  color: #a1a1aa;
  background: rgba(255,255,255,0.05);
  border: 1px solid #333;
  border-radius: 0.25rem;
  cursor: pointer;
  font-family: inherit;
  width: 100%;
}
.notify-btn:hover { color: #fff; background: rgba(255,255,255,0.1); }
.notify-btn.enabled { color: #4ade80; border-color: rgba(74,222,128,0.3); background: rgba(74,222,128,0.05); }
.notify-btn.enabled:hover { color: #86efac; }
.notify-btn.denied { color: rgba(161,161,170,0.5); cursor: not-allowed; }
.notify-btn svg { flex-shrink: 0; }
.top-players { width: 100%; margin-top: 0.5rem; text-align: center; }
.tp-tabs { display: flex; gap: 0.25rem; justify-content: center; margin: 0.25rem 0; }
.tp-tab {
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: 0.7rem;
  padding: 0.125rem 0.5rem;
  background: rgba(255,255,255,0.05);
  border: 1px solid #333;
  color: #a1a1aa;
  border-radius: 0.25rem;
  cursor: pointer;
  transition: all 0.15s;
}
.tp-tab:hover { color: #fff; }
.tp-tab.active { color: #000; background: #fff; border-color: #fff; }
.top-players-list { list-style: none; padding: 0; margin: 0.25rem 0 0; display: none; }
.top-players-list.active { display: block; }
.tp-empty { font-size: 0.75rem; color: #a1a1aa; padding: 0.5rem; text-align: center; font-family: "Courier New", monospace; }
.top-players-list li {
  display: grid;
  grid-template-columns: 1.5rem 1fr auto;
  gap: 0.5rem;
  align-items: baseline;
  font-size: 0.75rem;
  font-family: "Courier New", monospace;
  padding: 0.125rem 0.25rem;
  color: #d4d4d8;
}
.top-players-list li:nth-child(1) .tp-rank { color: #facc15; }
.top-players-list li:nth-child(2) .tp-rank { color: #e5e5e5; }
.top-players-list li:nth-child(3) .tp-rank { color: #c97a2b; }
.tp-rank { text-align: right; opacity: 0.8; font-weight: bold; }
.tp-name { text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-kills { color: #4ade80; font-weight: bold; }
.current-map { width: 100%; margin-top: 0.5rem; text-align: center; }
.map-label {
  font-size: 0.75rem;
  color: #a1a1aa;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-weight: bold;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  margin-bottom: 0.25rem;
}
.map-name {
  font-size: 1rem;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-family: Impact, 'Arial Narrow Bold', sans-serif;
  color: #fff;
}
.map-shot {
  width: 100%;
  border-radius: 0.375rem;
  margin-top: 0.25rem;
  aspect-ratio: 4/3;
  object-fit: cover;
  border: 1px solid #333;
}
.next-map { width: 100%; margin-top: 0.5rem; text-align: center; }
.next-map-timer {
  font-size: 1.125rem;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-family: "Courier New", monospace;
  color: #facc15;
}
.disclaimer {
  font-size: 0.75rem;
  color: #a1a1aa;
  font-weight: bold;
  margin-top: 1rem;
  text-align: center;
}
.disclaimer a {
  color: #fff;
  text-decoration: none;
  transition: color 0.15s;
}
.disclaimer a:hover { color: #fff; }
</style>
<!-- 100% privacy-first analytics -->
<script async src="https://scripts.simpleanalyticscdn.com/latest.js"></script>
<style>/* iOS zooms into inputs under 16px: keep the name field at 16px on touch devices */@media (pointer: coarse),(hover: none){input,select,textarea,.name-input{font-size:16px!important}}</style><script src="/assets/name-guard.js"></script>
</head>
<body>
<div class="bg-map" id="bgMap">
  <video class="bg-video" autoplay muted loop playsinline webkit-playsinline>
    <source src="/q3demoout_small.mp4" type="video/mp4"/>
  </video>
  <script>
  // iOS sometimes needs muted set via JS to allow autoplay
  var v = document.querySelector('.bg-video');
  v.muted = true;
  v.play().catch(function(){});
  </script>
</div>
<main>
  <div class="container">
    <img src="/q3logo.png" alt="Quake III Arena" class="logo"/>
    <h1>Quake III Multiplayer Online</h1>
    <div style="font-size:0.68rem;color:#fff;text-align:center;margin-top:-0.4rem;margin-bottom:0.4rem">A non-commercial unofficial preservation project</div>
    <form class="input-row" id="playForm">
      <input type="text" id="nameInput" name="name" placeholder="Player name" maxlength="32" autofocus class="name-input"/>
      <button type="submit" class="play-btn">Play</button>
    </form>

    <div class="players" id="players">
      <div class="players-title">5 players online &middot; 3 bots</div>
      <div class="players-list">
        <span class="player-tag active">mondongo}</span>
        <span class="player-tag bot">r0cket.man</span>
        <span class="player-tag bot">ripper</span>
        <span class="player-tag active">ITS-SIB</span>
        <span class="player-tag bot">m00nwalker</span>
        <span class="player-tag active">AMNITHALAMBU</span>
        <span class="player-tag active">CryoRaider67</span>
        <span class="player-tag active">QBr Professor</span>
      </div>
    </div>

    <div class="top-players">
      <div class="players-title">Top Players</div>
      <div class="tp-tabs" role="tablist">
        <button type="button" class="tp-tab" data-window="24h">24h</button>
        <button type="button" class="tp-tab active" data-window="7d">7d</button>
        <button type="button" class="tp-tab" data-window="30d">30d</button>
        <button type="button" class="tp-tab" data-window="all">All time</button>
      </div>
      <ol class="top-players-list" data-window="24h">
        <li><span class="tp-rank">1</span><span class="tp-name">Kven</span><span class="tp-kills">452 kills</span></li>
        <li><span class="tp-rank">2</span><span class="tp-name">spolem</span><span class="tp-kills">382 kills</span></li>
        <li><span class="tp-rank">3</span><span class="tp-name">Boberski</span><span class="tp-kills">380 kills</span></li>
        <li><span class="tp-rank">4</span><span class="tp-name">fifi</span><span class="tp-kills">341 kills</span></li>
        <li><span class="tp-rank">5</span><span class="tp-name">hpb</span><span class="tp-kills">326 kills</span></li>
        <li><span class="tp-rank">6</span><span class="tp-name">rfwas</span><span class="tp-kills">313 kills</span></li>
        <li><span class="tp-rank">7</span><span class="tp-name">tsk.bizar</span><span class="tp-kills">280 kills</span></li>
        <li><span class="tp-rank">8</span><span class="tp-name">gremblin</span><span class="tp-kills">279 kills</span></li>
        <li><span class="tp-rank">9</span><span class="tp-name">A412 feux follet</span><span class="tp-kills">273 kills</span></li>
        <li><span class="tp-rank">10</span><span class="tp-name">jess</span><span class="tp-kills">251 kills</span></li>
      </ol>
      <ol class="top-players-list active" data-window="7d">
        <li><span class="tp-rank">1</span><span class="tp-name">A412 feux follet</span><span class="tp-kills">2330 kills</span></li>
        <li><span class="tp-rank">2</span><span class="tp-name">spolem</span><span class="tp-kills">2272 kills</span></li>
        <li><span class="tp-rank">3</span><span class="tp-name">Kven</span><span class="tp-kills">2201 kills</span></li>
        <li><span class="tp-rank">4</span><span class="tp-name">Boberski</span><span class="tp-kills">1724 kills</span></li>
        <li><span class="tp-rank">5</span><span class="tp-name">Max</span><span class="tp-kills">1584 kills</span></li>
        <li><span class="tp-rank">6</span><span class="tp-name">tsk.bizar</span><span class="tp-kills">1551 kills</span></li>
        <li><span class="tp-rank">7</span><span class="tp-name">KONSORCJUM PANA ROBERTA</span><span class="tp-kills">1382 kills</span></li>
        <li><span class="tp-rank">8</span><span class="tp-name">Biltema</span><span class="tp-kills">1353 kills</span></li>
        <li><span class="tp-rank">9</span><span class="tp-name">mutlak butlan</span><span class="tp-kills">1285 kills</span></li>
        <li><span class="tp-rank">10</span><span class="tp-name">lecleb</span><span class="tp-kills">1190 kills</span></li>
      </ol>
      <ol class="top-players-list" data-window="30d">
        <li><span class="tp-rank">1</span><span class="tp-name">Diplodok Rex</span><span class="tp-kills">9058 kills</span></li>
        <li><span class="tp-rank">2</span><span class="tp-name">spolem</span><span class="tp-kills">8813 kills</span></li>
        <li><span class="tp-rank">3</span><span class="tp-name">Biltema</span><span class="tp-kills">8738 kills</span></li>
        <li><span class="tp-rank">4</span><span class="tp-name">BROMMM</span><span class="tp-kills">7546 kills</span></li>
        <li><span class="tp-rank">5</span><span class="tp-name">rhubarbPie</span><span class="tp-kills">6347 kills</span></li>
        <li><span class="tp-rank">6</span><span class="tp-name">A412 feux follet</span><span class="tp-kills">5653 kills</span></li>
        <li><span class="tp-rank">7</span><span class="tp-name">Max</span><span class="tp-kills">5615 kills</span></li>
        <li><span class="tp-rank">8</span><span class="tp-name">(:</span><span class="tp-kills">5549 kills</span></li>
        <li><span class="tp-rank">9</span><span class="tp-name">mutlak butlan</span><span class="tp-kills">4679 kills</span></li>
        <li><span class="tp-rank">10</span><span class="tp-name">CATZILLA</span><span class="tp-kills">4643 kills</span></li>
      </ol>
      <ol class="top-players-list" data-window="all">
        <li><span class="tp-rank">1</span><span class="tp-name">BROMMM</span><span class="tp-kills">17140 kills</span></li>
        <li><span class="tp-rank">2</span><span class="tp-name">spolem</span><span class="tp-kills">16510 kills</span></li>
        <li><span class="tp-rank">3</span><span class="tp-name">greywolve</span><span class="tp-kills">12912 kills</span></li>
        <li><span class="tp-rank">4</span><span class="tp-name">fifi</span><span class="tp-kills">12643 kills</span></li>
        <li><span class="tp-rank">5</span><span class="tp-name">Biltema</span><span class="tp-kills">11587 kills</span></li>
        <li><span class="tp-rank">6</span><span class="tp-name">DEX</span><span class="tp-kills">11250 kills</span></li>
        <li><span class="tp-rank">7</span><span class="tp-name">Diplodok Rex</span><span class="tp-kills">10066 kills</span></li>
        <li><span class="tp-rank">8</span><span class="tp-name">Hgraf</span><span class="tp-kills">7709 kills</span></li>
        <li><span class="tp-rank">9</span><span class="tp-name">Kven</span><span class="tp-kills">7551 kills</span></li>
        <li><span class="tp-rank">10</span><span class="tp-name">HPB</span><span class="tp-kills">7542 kills</span></li>
      </ol>
    </div>

    <div class="current-map" id="currentMap">
      <div class="map-label">Current Map</div>
      <div class="map-name" id="mapName">q3dm1</div>
      <img class="map-shot" id="mapShot" src="/levelshots/q3dm1.jpg" alt="q3dm1" onerror="this.style.display='none'" style="cursor:pointer" onclick="document.getElementById('nameInput').focus()"/>
    </div>

    <div class="next-map" id="nextMap">
      <div class="map-label">Next Map</div>
      <div class="next-map-timer" id="nextMapTimer">q3dm7</div>
    </div>

    <div class="daily-match" id="dailyMatch"></div>

    <button class="notify-btn" id="notifyBtn">
      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"></path><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"></path></svg>
      <span id="notifyText">Enable notifications</span>
    </button>

    <p class="disclaimer">
      By <a href="https://pieter.com/~pieter" target="_blank" rel="noopener noreferrer">pieter.com</a> (an online computer history museum)
      + powered by <a href="https://q3js.com" target="_blank" rel="noopener noreferrer">Q3JS</a> by <a href="https://x.com/lukathedev" target="_blank" rel="noopener noreferrer">@lukathedev</a>.
      Unofficial fan project — non-commercial and not affiliated with id Software.<br/>
      <br/>
      <span id="pieter-game-links" data-label="Like this? Also play: " data-sep=" &middot; "></span><script async src="https://gaming.pieter.com/game-links.js?v=2"></script>
    </p>
  </div>
</main>

<script>
// Restore saved player name
var nameInput = document.getElementById('nameInput');
var saved = localStorage.getItem('q3_player_name');
if (saved) nameInput.value = saved;

// --- banned-name guard: central /assets/name-guard.js (twin of /srv/util/nameguard.py) ---
function nameBad(n){ return !!(window.NameGuard && NameGuard.bad(n)); }
function rejectName(inp){inp.value='';inp.placeholder='NAME NOT ALLOWED';inp.style.boxShadow='0 0 0 2px #e0564a';setTimeout(function(){inp.placeholder='Player name';inp.style.boxShadow='';},2000);}
// --- end guard ---
document.getElementById('playForm').addEventListener('submit', function(e) {
  e.preventDefault();
  var name = nameInput.value.trim() || 'Player';
  if (nameBad(name)) { rejectName(nameInput); return; }
  localStorage.setItem('q3_player_name', name);
  window.location.href = 'https://q3.pieter.com/game2/game?host=q3.pieter.com&proxyPort=443&fs_game=baseq3&name=' + encodeURIComponent(name);
});

// Live-update player list
var playersEl = document.getElementById('players');
var currentPlayers = [{"name":"mondongo}","score":4,"ping":198},{"name":"^3r0cket^7.man","score":7,"ping":0},{"name":"^1ripper","score":2,"ping":0},{"name":"ITS-SIB","score":0,"ping":100},{"name":"^7m00n^5walker","score":6,"ping":0},{"name":"AMNITHALAMBU","score":3,"ping":251},{"name":"CryoRaider67","score":6,"ping":148},{"name":"^2Q^3Br^7 Professor","score":7,"ping":248}];

function fetchPlayers() {
  fetch('/api/players').then(function(r) { return r.json(); }).then(function(data) {
    currentPlayers = data;
    renderPlayers(data);
  }).catch(function() {});
}

function renderPlayers(players) {
  if (!players.length) { playersEl.innerHTML = ''; return; }
  /* count real humans (bots report ping 0); the list shows humans + bots */
  var n = 0, nb = 0, seenC = {};
  players.forEach(function(p) {
    var nm = p.name.replace(/\^[0-9]/g, '');
    if (nm === 'Spectator' || seenC[nm]) return;
    seenC[nm] = true;
    if (p.ping === 0) nb++; else n++;
  });
  var html = '<div class="players-title">' + n + ' player' + (n !== 1 ? 's' : '') + ' online' + (nb ? ' &middot; ' + nb + ' bot' + (nb!==1?'s':'') : '') + '</div>';
  html += '<div class="players-list">';
  var seen = {};
  players.forEach(function(p) {
    var name = p.name.replace(/\^[0-9]/g, '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (name === 'Spectator') return;
    if (seen[name]) return;
    seen[name] = true;
    var cls = p.ping === 0 ? 'bot' : 'active';
    html += '<span class="player-tag ' + cls + '">' + name + '</span>';
  });
  html += '</div>';
  playersEl.innerHTML = html;
}

setInterval(fetchPlayers, 10000);

// Top Players window selector
document.querySelectorAll('.tp-tab').forEach(function(tab) {
  tab.addEventListener('click', function() {
    var win = tab.getAttribute('data-window');
    document.querySelectorAll('.tp-tab').forEach(function(t) { t.classList.toggle('active', t === tab); });
    document.querySelectorAll('.top-players-list').forEach(function(l) {
      l.classList.toggle('active', l.getAttribute('data-window') === win);
    });
  });
});

// Live-update current map + next map countdown
var currentMapEl = document.getElementById('currentMap');
var nextMapEl = document.getElementById('nextMap');
var currentMapName = 'q3dm1';
var nextMapName = 'q3dm7';
var mapTimeLeftMs = 497738;
var lastFetchTime = Date.now();

function fetchServerInfo() {
  fetch('/api/serverinfo').then(function(r) { return r.json(); }).then(function(data) {
    if (data.mapname && data.mapname !== currentMapName) {
      currentMapName = data.mapname;
      renderMap(data.mapname);
    }
    nextMapName = data.nextmap || '';
    mapTimeLeftMs = data.timeLeftMs || 0;
    lastFetchTime = Date.now();
    renderNextMap();
  }).catch(function() {});
}

function renderMap(mapname) {
  if (!mapname) { currentMapEl.innerHTML = ''; return; }
  var html = '<div class="map-label">Current Map</div>';
  html += '<div class="map-name">' + mapname.replace(/</g, '&lt;') + '</div>';
  html += '<img class="map-shot" src="/levelshots/' + encodeURIComponent(mapname.toLowerCase()) + '.jpg" alt="' + mapname.replace(/"/g, '') + '" onerror="this.style.display=\'none\'" style="cursor:pointer" onclick="document.getElementById(\'nameInput\').focus()"/>';
  currentMapEl.innerHTML = html;
}

function renderNextMap() {
  if (!nextMapName) { nextMapEl.innerHTML = ''; return; }
  var elapsed = Date.now() - lastFetchTime;
  var remaining = Math.max(0, mapTimeLeftMs - elapsed);
  var secs = Math.floor(remaining / 1000);
  var m = Math.floor(secs / 60);
  var s = secs % 60;
  var timer = pad(m) + ':' + pad(s);
  var html = '<div class="map-label">Next Map</div>';
  html += '<div class="next-map-timer">' + nextMapName.replace(/</g, '&lt;') + ' in ' + timer + '</div>';
  nextMapEl.innerHTML = html;
}

setInterval(fetchServerInfo, 10000);
setInterval(renderNextMap, 1000);

// Daily match countdown (20:00 UTC)
function getNextMatch() {
  var now = new Date();
  var next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 20, 0, 0));
  if (now >= next) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}
function pad(n) { return n < 10 ? '0' + n : '' + n; }
function formatTimer(ms) {
  var s = Math.max(0, Math.floor(ms / 1000));
  return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
}

var dailyEl = document.getElementById('dailyMatch');
var notifyEnabled = false;
var dailyNotified = false;

function updateDaily() {
  var ms = getNextMatch().getTime() - Date.now();
  var localTime = getNextMatch().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  var isLive = ms <= 0 && ms > -3600000;
  var html = '<div class="daily-title">Daily Match @ ' + localTime + (tz ? ' ' + tz : '') + '</div>';
  if (isLive) {
    html += '<div class="daily-live">MATCH IS LIVE!</div>';
  } else {
    html += '<div class="daily-timer">' + formatTimer(ms) + '</div>';
  }
  if (notifyEnabled && !isLive) {
    html += '<div class="daily-notify-hint">You will get notified when the daily match starts</div>';
  }
  dailyEl.innerHTML = html;
  if (ms <= 0 && ms > -10000 && notifyEnabled && !dailyNotified && 'Notification' in window && Notification.permission === 'granted') {
    new Notification('Daily Quake III match is starting!', { icon: '/q3logo.png', body: 'Jump in now at q3.pieter.com', tag: 'daily-match' });
    dailyNotified = true;
  }
  if (ms > 10000) dailyNotified = false;
}
updateDaily();
setInterval(updateDaily, 1000);

// Web Push Notifications
var notifyBtn = document.getElementById('notifyBtn');
var notifyText = document.getElementById('notifyText');
var pushSubscription = null;

function urlBase64ToUint8Array(base64String) {
  var padding = '='.repeat((4 - base64String.length % 4) % 4);
  var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(base64);
  var arr = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function updateNotifyUI() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    notifyBtn.style.display = 'none';
    return;
  }
  if (Notification.permission === 'denied') {
    notifyBtn.className = 'notify-btn denied';
    notifyText.textContent = 'Notifications blocked by browser';
    notifyBtn.disabled = true;
  } else if (pushSubscription) {
    notifyBtn.className = 'notify-btn enabled';
    notifyText.textContent = 'Notifications enabled';
  } else {
    notifyBtn.className = 'notify-btn';
    notifyText.textContent = 'Enable notifications';
  }
}

async function subscribePush() {
  try {
    var reg = await navigator.serviceWorker.register('/sw.js');
    var resp = await fetch('/push/vapid-public-key');
    var data = await resp.json();
    var sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(data.publicKey)
    });
    pushSubscription = sub;
    await fetch('/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub.toJSON())
    });
    updateNotifyUI();
  } catch (e) {
    console.warn('Push subscribe failed:', e);
  }
}

async function unsubscribePush() {
  if (!pushSubscription) return;
  try {
    await fetch('/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: pushSubscription.endpoint })
    });
    await pushSubscription.unsubscribe();
    pushSubscription = null;
    updateNotifyUI();
  } catch (e) {
    console.warn('Push unsubscribe failed:', e);
  }
}

notifyBtn.addEventListener('click', function() {
  if (pushSubscription) {
    unsubscribePush();
  } else {
    subscribePush();
  }
});

// Check existing subscription on load, auto-subscribe if not yet subscribed
if ('serviceWorker' in navigator && 'PushManager' in window) {
  navigator.serviceWorker.register('/sw.js').then(function(reg) {
    reg.pushManager.getSubscription().then(function(sub) {
      pushSubscription = sub;
      updateNotifyUI();
      if (!sub && Notification.permission !== 'denied') {
        subscribePush();
      }
    });
  });
}
updateNotifyUI();
</script>
<script defer src="https://gaming.pieter.com/account.js?v=11"></script>
</body>
</html>
