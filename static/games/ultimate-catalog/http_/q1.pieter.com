<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="theme-color" content="#0a0a0a"/>
<meta name="color-scheme" content="dark"/>
<title>QuakeWorld Multiplayer Online - q1.pieter.com (Non-commercial and unofficial)</title>
<meta name="description" content="Play QuakeWorld in your browser at q1.pieter.com — multiplayer deathmatch, no install."/>
<link rel="canonical" href="https://q1.pieter.com/"/>
<meta property="og:title" content="QuakeWorld Online in Your Browser"/>
<meta property="og:description" content="QuakeWorld deathmatch in your browser, no install."/>
<meta property="og:url" content="https://q1.pieter.com/"/>
<meta property="og:image" content="https://q1.pieter.com/assets/og.jpg?v=2"/>
<meta property="og:type" content="website"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:image" content="https://q1.pieter.com/assets/og.jpg?v=2"/>
<link rel="icon" href="/favicon.ico?v=2" type="image/x-icon"/>
<link rel="apple-touch-icon" href="/favicon-180.png?v=2"/>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: "Courier New", monospace; background: #000; color: #fff; isolation: isolate; -webkit-font-smoothing: antialiased; }
.bg-map { position: fixed; inset: 0; z-index: -1; overflow: hidden; }
.bg-img { width: 100%; height: 100%; object-fit: cover; filter: blur(8px) brightness(0.25); transform: scale(1.1); }
/* live QTV of the server as the background (like the q3 landing video): rendered at half size and scaled up */
.bg-qtv { position: absolute; left: 0; top: 0; width: 50vw; height: 50vh; border: 0; transform: scale(2); transform-origin: 0 0; filter: brightness(0.9); pointer-events: none; opacity: 0; transition: opacity 1.2s; }
.bg-qtv.on { opacity: 1; }
.live-badge { position: fixed; top: 1rem; left: 1rem; z-index: 2; display: none; align-items: center; gap: 0.35rem; padding: 0.2rem 0.55rem; background: #e0261b; color: #fff; font-family: Impact, 'Arial Narrow Bold', sans-serif; font-size: 0.85rem; letter-spacing: 0.08em; text-transform: uppercase; border-radius: 0.25rem; text-decoration: none; }
.live-badge::before { content: ""; width: 0.45rem; height: 0.45rem; border-radius: 50%; background: #fff; animation: pulse 1.5s ease-in-out infinite; }
.live-badge.on { display: inline-flex; }
main { position: relative; display: flex; align-items: center; justify-content: center; min-height: 100vh; width: 100%; padding: 1.5rem; }
.container { display: flex; flex-direction: column; align-items: center; gap: 0.6rem; width: 20rem; max-width: 100%; }
.logo { width: 6.25rem; height: auto; margin-bottom: 0.25rem; filter: drop-shadow(0 2px 16px rgba(0,0,0,0.6)); }
h1 { font-family: Impact, 'Arial Narrow Bold', sans-serif; font-size: 1.75rem; text-transform: uppercase; letter-spacing: 0.05em; text-align: center; margin-bottom: 0.1rem; font-weight: normal; }
.tagline { font-size: 0.72rem; color: #5ad6a0; text-transform: uppercase; letter-spacing: 0.08em; font-family: Impact, sans-serif; margin-bottom: 0.35rem; }
.input-row { display: flex; gap: 0.5rem; width: 100%; }
.name-input { flex: 1; padding: 0.5rem 0.75rem; background: rgba(0,0,0,0.5); border: 1px solid #333; border-radius: 0.25rem; color: #fff; font-size: 0.875rem; font-family: Impact, sans-serif; text-transform: uppercase; letter-spacing: 0.05em; outline: none; }
.name-input:focus { box-shadow: 0 0 0 1px rgba(255,255,255,0.3); }
.name-input::placeholder { color: #888; text-transform: uppercase; }
.play-btn { padding: 0.5rem 1.25rem; background: #fff; color: #000; font-weight: bold; border: none; border-radius: 0.25rem; cursor: pointer; font-family: Impact, sans-serif; text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.875rem; transition: background 0.15s; }
.play-btn:hover { background: rgba(255,255,255,0.9); }
.hint { font-size: 0.7rem; color: rgba(255,255,255,0.35); margin-top: 0.1rem; text-align: center; }
.players { font-size: 0.8rem; color: #5ad6a0; font-family: Impact, sans-serif; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 0.4rem; min-height: 1rem; }
.players-list { display:flex; flex-wrap:wrap; gap:0.25rem; justify-content:center; margin-top:0.35rem; }
.player-tag { font-size:0.72rem; padding:0.1rem 0.45rem; border-radius:0.25rem; font-family:"Courier New",monospace; color:#5ad6a0; background:rgba(90,214,160,0.12); }
.player-tag.bot { color:rgba(255,255,255,0.45); background:rgba(255,255,255,0.07); }
.dot { display:inline-block; width:0.5rem; height:0.5rem; border-radius:50%; background:#5ad6a0; margin-right:0.35rem; vertical-align:middle; animation:pulse 2s ease-in-out infinite; }
@keyframes pulse { 0%,100%{opacity:1;} 50%{opacity:0.4;} }
.top { width: 100%; margin-top: 0.75rem; text-align: center; }
.top-title { font-size: 0.75rem; color: #a1a1aa; font-weight: bold; text-transform: uppercase; letter-spacing: 0.05em; font-family: Impact, sans-serif; }
.tabs { display: flex; gap: 0.25rem; justify-content: center; margin: 0.3rem 0; }
.tabs button { font-family: Impact, sans-serif; text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.7rem; padding: 0.1rem 0.5rem; background: rgba(255,255,255,0.05); border: 1px solid #333; color: #a1a1aa; border-radius: 0.25rem; cursor: pointer; }
.tabs button.on { color: #000; background: #fff; border-color: #fff; }
.toplist { list-style: none; padding: 0; margin: 0.25rem 0 0; }
.toplist li { display: grid; grid-template-columns: 1.4rem 1fr auto; gap: 0.5rem; align-items: baseline; font-size: 0.75rem; font-family: "Courier New", monospace; padding: 0.1rem 0.25rem; color: #d4d4d8; }
.toplist li:nth-child(1) .r { color: #facc15; } .toplist li:nth-child(2) .r { color: #e5e5e5; } .toplist li:nth-child(3) .r { color: #c97a2b; }
.r { text-align: right; font-weight: bold; opacity: 0.8; } .n { text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .f { color: #5ad6a0; font-weight: bold; }
.disclaimer { font-size: 0.72rem; color: #a1a1aa; font-weight: bold; margin-top: 1.25rem; text-align: center; line-height: 1.6; }
.disclaimer a { color: #fff; text-decoration: none; }
.disclaimer a:hover { text-decoration: underline; }

.daily-match { width:100%; margin-top:0.75rem; text-align:center; }
.daily-title { font-size:0.75rem; color:#a1a1aa; text-transform:uppercase; letter-spacing:0.05em; font-weight:bold; font-family:Impact,'Arial Narrow Bold',sans-serif; }
.daily-timer { font-size:1.125rem; font-weight:bold; text-transform:uppercase; letter-spacing:0.05em; font-family:"Courier New",monospace; color:#fff; }
.daily-live { font-size:1.125rem; font-weight:bold; text-transform:uppercase; letter-spacing:0.05em; font-family:Impact,'Arial Narrow Bold',sans-serif; color:#4ade80; animation:dailypulse 2s cubic-bezier(0.4,0,0.6,1) infinite; }
@keyframes dailypulse { 0%,100%{opacity:1;} 50%{opacity:0.5;} }

.notify-btn { display:flex; align-items:center; justify-content:center; gap:0.5rem; font-size:0.875rem; margin-top:0.75rem; padding:0.5rem 1rem; transition:all 0.15s; text-align:center; color:#a1a1aa; background:rgba(255,255,255,0.05); border:1px solid #333; border-radius:0.25rem; cursor:pointer; font-family:inherit; width:100%; }
.notify-btn:hover { color:#fff; background:rgba(255,255,255,0.1); }
.notify-btn.enabled { color:#4ade80; border-color:rgba(74,222,128,0.3); background:rgba(74,222,128,0.05); }
.notify-btn.enabled:hover { color:#86efac; }
.notify-btn.denied { color:#a1a1aa; opacity:0.6; cursor:not-allowed; }
</style>
<style>/* iOS zooms into inputs under 16px: keep the name field at 16px on touch devices */@media (pointer: coarse),(hover: none){input,select,textarea,.name-input{font-size:16px!important}}</style><script src="/assets/name-guard.js"></script>
</head>
<body>
<div class="bg-map"><img class="bg-img" src="/og.jpg?v=2" alt=""/></div>
<a class="live-badge" id="liveBadge" href="/qtv" title="Watch the live game">Live</a>
<main>
  <div class="container">
    <img src="/q1logo.png?v=1" alt="Quake" class="logo"/>
    <h1>QuakeWorld Multiplayer Online</h1>
    <div style="font-size:0.68rem;color:#fff;text-align:center;margin-top:-0.2rem">A non-commercial unofficial preservation project by <a href="https://pieter.com" target="_blank" rel="noopener noreferrer" style="color:#fff;text-decoration:underline">pieter.com</a></div>
    <form class="input-row" id="playForm">
      <input type="text" id="nameInput" name="name" placeholder="Player name" maxlength="15" autocomplete="off" autofocus class="name-input"/>
      <button type="submit" class="play-btn">Play</button>
    </form>
    <div class="players" id="players"></div>
    <div class="players-list" id="playerlist"></div>
    <button class="notify-btn" id="notifyBtn">
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"></path><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"></path></svg>
    <span id="notifyText">Enable notifications</span>
  </button>
  <div class="daily-match" id="dailyMatch"></div>
    <div class="top" id="top" hidden>
      <div class="top-title">Top Players</div>
      <div class="tabs" id="tabs">
        <button data-w="24h">24h</button>
        <button data-w="7d" class="on">7d</button>
        <button data-w="all">All</button>
      </div>
      <ol class="toplist" id="toplist"></ol>
    </div>
    <p class="disclaimer">
      By <a href="https://pieter.com/~pieter" target="_blank" rel="noopener noreferrer">pieter.com</a> (an online computer history museum).
      Powered by <a href="https://www.fteqw.org" target="_blank" rel="noopener noreferrer">FTE QuakeWorld</a>.
      Unofficial fan project — non-commercial and not affiliated with id Software.<br/>
      Prefer the classic? <a href="https://pieter.com/win31" target="_blank" rel="noopener noreferrer">Play DOS Quake 1 (serial)</a><br/>
      <span id="pieter-game-links" data-label="Also play: " data-sep=" &middot; "></span><script async src="https://gaming.pieter.com/game-links.js?v=2"></script>
    </p>
  </div>
</main>
<script>
var nameInput = document.getElementById('nameInput');
try { var saved = localStorage.getItem('q1_player_name'); if (saved) nameInput.value = saved; } catch(e){}
function sanitize(s){ return s.replace(/[^A-Za-z0-9 _.\[\]\-]/g, '').trim().slice(0, 15); }

// --- banned-name guard: central /assets/name-guard.js (twin of /srv/util/nameguard.py) ---
function nameBad(n){ return !!(window.NameGuard && NameGuard.bad(n)); }
function rejectName(inp){inp.value='';inp.placeholder='NAME NOT ALLOWED';inp.style.boxShadow='0 0 0 2px #e0564a';setTimeout(function(){inp.placeholder='Player name';inp.style.boxShadow='';},2000);}
// --- end guard ---
function isMobileDevice(){
  var ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Silk/i.test(ua)
      || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820 && !/Windows/.test(ua));
}
document.getElementById('playForm').addEventListener('submit', function(e){
  e.preventDefault();
  // phones/tablets play too: the game page has the shared touch controls (no more "Desktop required")
  var name = sanitize(nameInput.value);
  if (name && nameBad(name)) { rejectName(nameInput); return; }
  try { if (name) localStorage.setItem('q1_player_name', name); } catch(e){}
  bgStop(); // drop the live background first: its engine would ask "Leave site?"
  window.location.href = '/play' + (name ? '?name=' + encodeURIComponent(name) : '');
});
// live player count from the QW server
function fetchPlayers(){
  fetch('/fteinfo', {cache:'no-store'}).then(function(r){return r.json();}).then(function(d){
    var names = d.names||[], n = names.filter(function(p){return !p.b;}).length, nb = names.length - n;   /* count real humans; the list shows humans + bots */
    bgUpdate(n);
    var el = document.getElementById('players');
    if (names.length) el.innerHTML = '<span class="dot"></span>' + n + ' player' + (n!==1?'s':'') + ' online' + (nb ? ' &middot; ' + nb + ' bot' + (nb!==1?'s':'') : '') + (d.map ? ' &middot; map ' + d.map : '');
    else el.innerHTML = '';
    document.getElementById('playerlist').innerHTML = names.map(function(p){
      return '<span class="player-tag'+(p.b?' bot':'')+'">'+esc(p.n)+'</span>';
    }).join('');
  }).catch(function(){});
}
fetchPlayers(); setInterval(fetchPlayers, 10000);

// Live background: watch the real game through /qtv?bg=1 (silent, no HUD) in an iframe behind the page, faded in once
// the stream shows. Desktop only (it runs the whole engine + ~6 MB wasm), and only while someone is on the server:
// an empty server sends no frames and the viewer drops to the menu.
var bgQtv = null, bgDeadAt = 0;
function bgWanted(n){
  if (isMobileDevice() || document.hidden) return false;
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch(e){}
  return n > 0 && Date.now() - bgDeadAt > 60000;
}
function bgStop(){ if (bgQtv) { bgQtv.remove(); bgQtv = null; } document.getElementById('liveBadge').classList.remove('on'); }
function bgUpdate(n){
  if (!bgWanted(n)) { if (n === 0 || document.hidden) bgStop(); return; }
  if (bgQtv) return;
  bgQtv = document.createElement('iframe');
  bgQtv.className = 'bg-qtv'; bgQtv.src = '/qtv?bg=1'; bgQtv.tabIndex = -1;
  bgQtv.setAttribute('aria-hidden', 'true'); bgQtv.setAttribute('title', '');
  document.querySelector('.bg-map').appendChild(bgQtv);
}
addEventListener('message', function(e){
  if (e.origin !== location.origin || !bgQtv || e.source !== bgQtv.contentWindow || !e.data) return;
  if (e.data.ptQtv === 'live') { bgQtv.classList.add('on'); document.getElementById('liveBadge').classList.add('on'); }
  if (e.data.ptQtv === 'dead') { bgDeadAt = Date.now(); bgStop(); }
});
document.addEventListener('visibilitychange', function(){ if (document.hidden) bgStop(); else fetchPlayers(); });
// the engine focuses itself when it rejoins after a map change, which would pull typing away from the name box
var bgLastFocus = nameInput;
document.addEventListener('focusin', function(e){ if (e.target !== bgQtv) bgLastFocus = e.target; });
addEventListener('blur', function(){ setTimeout(function(){ if (bgQtv && document.activeElement === bgQtv) { try { bgLastFocus.focus({preventScroll: true}); } catch(e){} } }, 0); });

// Top Players leaderboard
var topData = {}, curWin = '7d';
function esc(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;'); }
function renderTop(){
  var rows = topData[curWin] || [];
  var box = document.getElementById('top'), list = document.getElementById('toplist');
  var any = (topData['24h']||[]).length || (topData['7d']||[]).length || (topData['all']||[]).length;
  box.hidden = !any;
  list.innerHTML = rows.length ? rows.map(function(p,i){
    return '<li><span class="r">'+(i+1)+'</span><span class="n">'+esc(p.name)+'</span><span class="f">'+p.frags+'</span></li>';
  }).join('') : '<li style="color:#a1a1aa;font-family:Courier New">No frags yet</li>';
}
function fetchTop(){
  fetch('/ftetop', {cache:'no-store'}).then(function(r){return r.json();}).then(function(d){ topData=d; renderTop(); }).catch(function(){});
}
document.getElementById('tabs').addEventListener('click', function(e){
  if (e.target.tagName!=='BUTTON') return;
  curWin = e.target.getAttribute('data-w');
  [].forEach.call(this.children, function(b){ b.classList.toggle('on', b===e.target); });
  renderTop();
});
fetchTop(); setInterval(fetchTop, 15000);
</script>
<!-- 100% privacy-first analytics --><script async src="https://scripts.simpleanalyticscdn.com/latest.js"></script>
<script>
(function(){
  var el=document.getElementById('dailyMatch'); if(!el) return;
  function nextMatch(){var n=new Date();var d=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate(),20,0,0));if(n>=d)d.setUTCDate(d.getUTCDate()+1);return d;}
  function p(n){return n<10?'0'+n:''+n;}
  function fmt(ms){var s=Math.max(0,Math.floor(ms/1000));return p(Math.floor(s/3600))+':'+p(Math.floor((s%3600)/60))+':'+p(s%60);}
  function upd(){var d=nextMatch();var ms=d.getTime()-Date.now();var lt=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false});var tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';var live=ms<=0&&ms>-3600000;var h='<div class="daily-title">Daily Match @ '+lt+(tz?' '+tz:'')+'</div>';h+=live?'<div class="daily-live">MATCH IS LIVE!</div>':'<div class="daily-timer">'+fmt(ms)+'</div>';el.innerHTML=h;}
  upd(); setInterval(upd,1000);
})();
</script>
<script>
(function(){
  var notifyBtn=document.getElementById('notifyBtn'); if(!notifyBtn) return;
  var notifyText=document.getElementById('notifyText'); var pushSubscription=null;
  function u8(b){var p='='.repeat((4-b.length%4)%4);var s=(b+p).replace(/-/g,'+').replace(/_/g,'/');var r=atob(s);var a=new Uint8Array(r.length);for(var i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return a;}
  function ui(){ if(!('serviceWorker' in navigator)||!('PushManager' in window)){notifyBtn.style.display='none';return;}
    if(Notification.permission==='denied'){notifyBtn.className='notify-btn denied';notifyText.textContent='Notifications blocked by browser';notifyBtn.disabled=true;}
    else if(pushSubscription){notifyBtn.className='notify-btn enabled';notifyText.textContent='Notifications enabled';}
    else{notifyBtn.className='notify-btn';notifyText.textContent='Enable notifications';} }
  async function sub(){ try{ var reg=await navigator.serviceWorker.register('/sw.js'); var resp=await fetch('/push/vapid-public-key'); var data=await resp.json();
    var s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(data.publicKey)}); pushSubscription=s;
    await fetch('/push/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(s.toJSON())}); ui(); }catch(e){console.warn('push sub failed',e);} }
  async function unsub(){ if(!pushSubscription)return; try{ await fetch('/push/unsubscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:pushSubscription.endpoint})}); await pushSubscription.unsubscribe(); pushSubscription=null; ui(); }catch(e){console.warn('push unsub failed',e);} }
  notifyBtn.addEventListener('click',function(){ if(pushSubscription)unsub(); else sub(); });
  if('serviceWorker' in navigator && 'PushManager' in window){ navigator.serviceWorker.register('/sw.js').then(function(reg){ reg.pushManager.getSubscription().then(function(s){ pushSubscription=s; ui(); if(!s && Notification.permission!=='denied'){sub();} }); }); }
  ui();
})();
</script>
<script defer src="https://gaming.pieter.com/account.js?v=11"></script>
</body>
</html>
