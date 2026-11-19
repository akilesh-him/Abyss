<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Hit &amp; Run · 875682ef63f2cd50</title>
<style>
:root{--shar-bg:#111214;--shar-surface:#18191c;--shar-text:#e8e8e6;--shar-muted:#9b9c9e;--shar-line:#2b2c30;--shar-accent:#f0c94a;--shar-accent-text:#141414;--shar-danger:#ff8f80;--shar-ok:#8fd19e;--shar-radius:4px;--shar-font:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--shar-mono:ui-monospace,"DejaVu Sans Mono","Cascadia Mono",Consolas,monospace;color-scheme:dark}
main,#game-session,:where(button,input,select,textarea){box-sizing:border-box}
html,body{margin:0;background:var(--shar-bg);color:var(--shar-text);font:15px/1.5 var(--shar-font)}
main{max-width:1440px;margin:auto;padding:max(12px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(32px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px))}
[hidden]{display:none!important}
:where(h1){margin:0 0 8px;font-size:22px;font-weight:600;line-height:1.3}
:where(h2){margin:0 0 8px;font-size:17px;font-weight:600;line-height:1.3}
:where(h3,h4){margin:16px 0 8px;font-size:15px;font-weight:600;line-height:1.4}
:where(p){margin:8px 0}
:where(small){font-size:13px;color:var(--shar-muted)}
:where(a){color:var(--shar-text);text-decoration:underline;text-underline-offset:2px}
:where(button){min-height:36px;padding:0 14px;border:1px solid var(--shar-line);border-radius:var(--shar-radius);background:transparent;color:var(--shar-text);font:500 14px/1.2 var(--shar-font);cursor:pointer}
:where(button:hover:not(:disabled)){border-color:var(--shar-muted)}
:where(button[aria-pressed=true]){border-color:var(--shar-accent);color:var(--shar-accent)}
:where(button:disabled){opacity:.5;cursor:default}
#start{background:var(--shar-accent);border-color:var(--shar-accent);color:var(--shar-accent-text)}
:where(input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file]),select,textarea){min-height:36px;max-width:100%;padding:0 10px;border:1px solid var(--shar-line);border-radius:var(--shar-radius);background:var(--shar-surface);color:var(--shar-text);font:15px/1.4 var(--shar-font)}
:where(textarea){padding:8px 10px}
:where(input:disabled,select:disabled,textarea:disabled){opacity:.5}
:where(input[type=checkbox],input[type=radio],input[type=range]){accent-color:var(--shar-accent)}
@media (pointer:coarse){input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea{font-size:16px!important}}section>h2+.shar-controls-card{border-top:0;padding-top:0;margin-top:8px}
/* Game first: a one-line header, then the game, then everything else in a reading-width column. */
.shar-site-header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;margin:0 0 8px}
.shar-site-header>#share-invite-container{margin-left:auto}
.shar-site-header h1{margin:0;font-size:20px;font-weight:700}
.shar-prebeta{margin:0;color:var(--shar-muted);font-size:13px}
.shar-prebeta strong{color:var(--shar-accent);font-weight:600}
#launcher-setup>:not(#launcher-stage),#log-details{max-width:760px}
:where(:focus-visible:not(#canvas)){outline:2px solid var(--shar-accent);outline-offset:2px}
:where(details){margin:12px 0}
:where(summary){font-weight:500;cursor:pointer}
:where(details[open]>summary){margin-bottom:8px}
/* Sections: space and one hairline (after the base details margin, which it overrides). */
:where(#mod-launcher-container>section:has(>h2),#launcher-setup>section[aria-labelledby],#log-details){margin-top:24px;padding-top:16px;border-top:1px solid var(--shar-line)}
.shar-launcher-setting{display:grid;grid-template-columns:minmax(140px,200px) 1fr;gap:8px 16px;align-items:center;justify-items:start;margin:8px 0;color:var(--shar-muted)}
.shar-launcher-setting>small{grid-column:2}
.shar-launcher-setting:where(:has(>input[type=checkbox]+label)){display:flex;flex-wrap:wrap;gap:8px}
.shar-launcher-mod-actions{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
@media (max-width:520px){.shar-launcher-setting{grid-template-columns:1fr;gap:4px}.shar-launcher-setting>small{grid-column:auto}}
#status,.shar-launcher-status,.setup-help,.shar-save-backup [data-save-status]{color:var(--shar-muted);font-size:13px}
#status[role=alert],.shar-save-backup [data-tone=error]{color:var(--shar-danger)}
/* Before Start the stage holds Start where the game will appear; the game replaces it. */
#launcher-stage{display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:16/9;max-height:calc(100dvh - 128px);min-height:220px;background:#000;border-radius:var(--shar-radius)}
#game-session:not([hidden])~#launcher-setup>#launcher-stage{display:none}
#launcher-start-controls{display:flex;flex-direction:column;align-items:center;gap:12px;padding:24px;text-align:center}
#launcher-start-controls .setup-help{margin:0}
#launcher-stage #start{min-height:48px;padding:0 32px;font-size:17px;font-weight:600}
#game-session{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#game-session>.game-heading{display:flex;flex:1 1 auto;flex-wrap:wrap;align-items:center;gap:8px}
.game-heading h2{margin:0 auto 0 0;font-size:15px;font-weight:500;color:var(--shar-muted)}
#game-session>.game-view-controls{margin:0}
#game-session>#runtime-tools:empty{display:none}
#game-session>#runtime-tools,#game-session>#game-view{flex:0 0 100%}
:where(#game-view) .game-view-exit{min-height:28px;padding:0 8px;border-color:transparent;background:rgba(17,18,20,.82);font-size:12px}
#canvas{display:block;max-width:100%;height:auto;background:#000}
pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;font:12px/1.5 var(--shar-mono);color:var(--shar-muted)}
#game-rates{font:12px/1.5 var(--shar-mono);color:var(--shar-muted)}
</style></head>
<body><main>
<header class="shar-site-header"><h1>The Simpsons: Hit &amp; Run</h1><p class="shar-prebeta" role="note"><strong>Pre-beta.</strong> Expect bugs and disconnects.</p><div id="share-invite-container"></div></header>
<section id="game-session" aria-label="Game" hidden>
<div class="game-heading"><h2 id="game-title">Game</h2><button id="game-controls" type="button" data-keep-focus>Controls</button> <button id="back-to-setup" type="button">Back to setup</button></div>
<div id="runtime-tools"></div>
<canvas id="canvas" width="800" height="600" tabindex="0" aria-label="Game"></canvas>
</section>
<section id="launcher-setup" aria-label="Game setup">
<div id="launcher-stage">
<div id="launcher-start-controls"><button id="start" type="button" disabled>Start level</button><p class="setup-help">Sound starts with the game. Settings are below.</p></div>
</div>
<p id="status" role="status" aria-live="polite">Preparing…</p>
<div id="mod-launcher-container"></div>
<section aria-labelledby="options-heading"><h2 id="options-heading">Options</h2><div id="launcher-options-container"></div></section>
<details id="level-controls"><summary>Level (optional)</summary>
<div class="shar-launcher-setting"><label for="level-select">Startup</label><select id="level-select"><option value="menu">Title screen / load save</option><option value="1">Level 1</option><option value="2">Level 2</option><option value="3">Level 3</option><option value="4">Level 4</option><option value="5">Level 5</option><option value="6">Level 6</option><option value="7">Level 7</option></select></div>
</details>
</section>
<details id="log-details"><summary>Development log</summary><pre id="log"></pre><details id="performance-details"><summary>Performance</summary><p id="game-rates">Waiting…</p><details id="counter-details"><summary>Raw counters</summary><pre id="world-observer">Waiting…</pre></details></details></details>
</main>
<script data-cfasync="false">
var SHAR_BUILD_ID='875682ef63f2cd50';globalThis.SHAR_BUILD_ID=SHAR_BUILD_ID;
var gameHostEngineLaunched=false,gameHostUpdateAvailable=false,gameHostUpdatePending=null;
function gameHostUpdateNotice(message){
  var banner=document.getElementById('shar-update-banner');
  if(!banner){banner=document.createElement('div');banner.id='shar-update-banner';banner.setAttribute('role','status');banner.style.cssText='position:fixed;bottom:max(12px,env(safe-area-inset-bottom,0px));left:max(12px,env(safe-area-inset-left,0px));z-index:1000;max-width:calc(100% - 24px);padding:4px 8px;border-radius:var(--shar-radius,4px);background:rgba(17,18,20,.82);color:var(--shar-text,#e8e8e6);font:12px/1.4 var(--shar-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)';document.body.append(banner);}
  banner.textContent=message;
}
function gameHostReleaseChanged(){
  gameHostUpdateAvailable=true;
  // The game keeps progress in memory until the player saves; updating reloads the page.
  if(gameHostEngineLaunched){gameHostUpdateNotice('Update ready. Save first (Pause > Save Game), then Back to setup.');const back=document.getElementById('back-to-setup');if(back){back.textContent='Back to setup and update';back.title='Save first (Pause > Save Game). Unsaved progress is lost.';}return false;}
  var button=document.getElementById('start');if(button)button.disabled=true;
  var now=Date.now(),key='shar-build-reload-at',last;
  try{last=sessionStorage.getItem(key);if(last!==null&&(!/^\d+$/.test(last)||now-Number(last)<60000)){gameHostUpdateNotice('Update ready. Reload in 60 seconds.');return false;}sessionStorage.setItem(key,String(now));}
  catch{gameHostUpdateNotice('Update ready. Reload to update.');return false;}
  const saveService=globalThis.sharGetSaveService?.()||globalThis.Module?.sharBrowserSave;
  if(!saveService){location.reload();return false;}
  if(typeof globalThis.sharReloadAfterSaveFlush!=='function'){gameHostUpdateNotice('Finish saving before updating.');return false;}
  void globalThis.sharReloadAfterSaveFlush().catch(error=>gameHostUpdateNotice('Finish saving first: '+error.message));return false;
}
function gameHostAcceptBuildConfig(config){
  if(!config||typeof config!=='object'||Array.isArray(config)||typeof config.buildId!=='string'||config.buildId.length!==16||!/^[0-9a-f]{16}$/.test(config.buildId))throw new Error('The game build configuration has an invalid release identity.');
  return config.buildId===SHAR_BUILD_ID&&!gameHostUpdateAvailable?true:gameHostReleaseChanged();
}
async function gameHostFetchBuildConfig(){
  if(!gameHostUpdatePending)gameHostUpdatePending=(async()=>{const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);try{const response=await fetch('/build-config.json',{cache:'no-store',signal:controller.signal});if(!response.ok)throw new Error('The game build configuration is unavailable ('+response.status+').');const config=await response.json();return {config,accepted:gameHostAcceptBuildConfig(config)};}finally{clearTimeout(timeout);}})().finally(()=>{gameHostUpdatePending=null;});
  return gameHostUpdatePending;
}
async function gameHostCheckForUpdate(options={}){
  try{return (await gameHostFetchBuildConfig()).accepted;}catch(error){if(options.required)throw error;return false;}
}
function gameHostRuntimeLoadFailure(error){
  // A failed import or fetch may be a network blip: confirm with the server before reacting.
  if(error instanceof TypeError&&/import|module|fetch/i.test(error.message||''))void gameHostCheckForUpdate();
}
function gameHostIsReleaseURL(value,engine=false){
  try{const url=new URL(value,location.href),origin=new URL(location.href);if(url.origin!==origin.origin)return false;const prefix='/v/'+SHAR_BUILD_ID+'/';return url.pathname.startsWith(prefix)&&/^(?:runtime\/|game\.(?:js|wasm|worker\.js|data)$)/.test(url.pathname.slice(prefix.length))||engine&&url.pathname==='/v/875682ef63f2cd50/game.js';}catch{return false;}
}
var gameHostReleaseFetch=globalThis.fetch;
globalThis.fetch=async function(input,options){const response=await gameHostReleaseFetch.call(this,input,options);if(response.status===404&&gameHostIsReleaseURL(typeof input==='string'||input instanceof URL?input:input?.url))gameHostReleaseChanged();return response;};
if(typeof PerformanceObserver==='function')try{const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries())if(entry.responseStatus===404&&gameHostIsReleaseURL(entry.name))gameHostReleaseChanged();});observer.observe({type:'resource',buffered:true});}catch{/* Resource timing is optional; lifecycle and fetch checks remain active. */}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void gameHostCheckForUpdate();});
addEventListener('pageshow',event=>{if(event.persisted)void gameHostCheckForUpdate();});
addEventListener('online',()=>{void gameHostCheckForUpdate();});
addEventListener('unhandledrejection',event=>gameHostRuntimeLoadFailure(event.reason));
addEventListener('error',event=>{const url=event.target?.src||event.filename;if(url&&gameHostIsReleaseURL(url,true))void gameHostCheckForUpdate();},true);
setInterval(()=>{void gameHostCheckForUpdate();},300000);
</script>
<script data-cfasync="false" src="/v/875682ef63f2cd50/runtime/browser_save.js"></script>
<script data-cfasync="false">
var gameHostEvidence={state:'preparing',heartbeat:0,lines:[],errors:[],started:false};
var Module;

var gameHostLevelText=new URLSearchParams(location.search).get('level');
var gameHostSelectedLevel=/^[1-7]$/.test(gameHostLevelText||'')?Number(gameHostLevelText):1;
var gameHostNormalStartup=new URLSearchParams(location.search).get('startup')==='menu'||!/^[1-7]$/.test(gameHostLevelText||'');
var gameHostStartupArguments=gameHostNormalStartup?[]:['SKIPFE','L'+gameHostSelectedLevel,'M1'];
gameHostEvidence.originalStartupArguments=gameHostStartupArguments.slice();
document.title=(gameHostNormalStartup?'Hit & Run · Title screen':'Hit & Run · Level '+gameHostSelectedLevel)+' · '+SHAR_BUILD_ID;
var gameHostLevelSelect=document.getElementById('level-select');
gameHostLevelSelect.value=gameHostNormalStartup?'menu':String(gameHostSelectedLevel);
document.getElementById('level-controls').open=!gameHostNormalStartup;
function gameHostUpdateStartLabel(){
  document.getElementById('start').textContent=gameHostLevelSelect.value==='menu'?'Start game':'Start level';
}
gameHostUpdateStartLabel();
gameHostLevelSelect.addEventListener('change',gameHostUpdateStartLabel);
function gameHostApplyStartupSelection(){
  var choice=gameHostLevelSelect.value;
  if(choice!=='menu'&&!/^[1-7]$/.test(choice))throw new Error('Choose a valid level.');
  gameHostNormalStartup=choice==='menu';
  if(!gameHostNormalStartup)gameHostSelectedLevel=Number(choice);
  gameHostStartupArguments=gameHostNormalStartup?[]:['SKIPFE','L'+gameHostSelectedLevel,'M1'];
  gameHostEvidence.originalStartupArguments=gameHostStartupArguments.slice();
  document.title=(gameHostNormalStartup?'Hit & Run · Title screen':'Hit & Run · Level '+gameHostSelectedLevel)+' · '+SHAR_BUILD_ID;
  document.getElementById('game-title').textContent=gameHostNormalStartup?'Title screen':'Level '+gameHostSelectedLevel;
  var next=new URL(location.href);
  if(gameHostNormalStartup){next.searchParams.set('startup','menu');next.searchParams.delete('level');}
  else{next.searchParams.set('level',String(gameHostSelectedLevel));next.searchParams.delete('startup');}
  history.replaceState(null,'',next.href);
  gameHostLevelSelect.disabled=true;
}
function gameHostScrollPlayer(){
  var view=globalThis.gameHostView?.view;
  (view?.previousElementSibling||document.getElementById('canvas')).scrollIntoView({block:'start'});
  globalThis.gameHostView?.fit();
}
function gameHostShowGame(){
  document.getElementById('game-session').hidden=false;
  requestAnimationFrame(gameHostScrollPlayer);
}
function gameHostHideGame(){
  document.getElementById('game-session').hidden=true;
}
function gameHostIsPageControl(target){return !!target?.closest?.('button,summary,a');}
function gameHostIsTextEntry(target){
  if(!target)return false;
  if(target.isContentEditable)return true;
  var tag=String(target.tagName||'').toUpperCase();
  return tag==='TEXTAREA'||tag==='INPUT'&&/^(?:text|search|email|number|password|tel|url|date|datetime-local|month|time|week)$/i.test(target.type||'text');
}
// Keys typed on page buttons, disclosures and links stay on the page.
for(var gameHostKeyEvent of ['keydown','keyup'])addEventListener(gameHostKeyEvent,function(event){
  if(globalThis.gameHostMultiplayerUIInput?.ownsInput?.())return;
  if(gameHostIsPageControl(event.target))event.stopImmediatePropagation();
},true);
// Only real typing pauses game input: the controller stays live on page
// buttons, disclosures, links, checkboxes and menus. The native host counts
// every INPUT and SELECT as typing, so answer for those here.
addEventListener('focusin',function(event){
  var target=event.target,input=globalThis.Module?.sharBrowserInputHost;
  if(gameHostIsPageControl(target)){
    // Key-ups now land on the page control and are kept from the game, so
    // release held game keys; the controller resumes on its next sample.
    if(input?.controllers&&!input.editing){input.controllers.focus(false);input.controllers.focus(!!input.active);}
    return;
  }
  if(gameHostIsTextEntry(target)||!/^(?:INPUT|SELECT)$/.test(String(target?.tagName||'').toUpperCase()))return;
  event.stopImmediatePropagation();
  if(input&&input.editing){input.editing=false;input.controllers?.focus(!!input.active);input.resync?.();}
},true);
// The input host cancels mousedown's default action, so clicking the game
// would leave focus on the last page control and keep its keys away from the
// game. Pointing at the game always hands it keyboard focus back.
document.getElementById('canvas').addEventListener('pointerdown',function(){this.focus({preventScroll:true});},true);
// After a page control is clicked during play, keys go back to the game.
addEventListener('click',function(event){
  var target=event.target,control=target?.closest?.('button,summary,a,label,input[type=checkbox],input[type=radio]');
  if(!event.detail||!control||!globalThis.Module?.sharBrowserInputHost||control.closest('[data-keep-focus],dialog,[role=dialog],#game-view'))return;
  setTimeout(function(){
    var active=document.activeElement;
    if(!globalThis.Module?.sharBrowserInputHost||gameHostIsTextEntry(active)||/^SELECT$/i.test(active?.tagName||'')||active?.closest?.('dialog,[role=dialog]'))return;
    document.getElementById('canvas').focus({preventScroll:true});
  },0);
});
document.getElementById('game-controls')?.addEventListener('click',function(){
  var card=document.getElementById('shar-controls-card');
  if(!card)return;
  card.scrollIntoView({block:'start'});
  (card.querySelector('[aria-pressed="true"]')||card.querySelector('button'))?.focus({preventScroll:true});
});
document.getElementById('back-to-setup').addEventListener('click',async function(){
  var back=this;back.disabled=true;
  // Resolves false when the player chooses to go back and save first.
  try{if(typeof globalThis.sharReloadAfterSaveFlush!=='function')throw new Error('Finish saving first, then restart.');if(await globalThis.sharReloadAfterSaveFlush()===false)back.disabled=false;}
  catch(error){globalThis.sharShowSaveStorageError?.(error);document.getElementById('status').textContent='Could not save: '+(error.message||String(error));back.disabled=false;}
});

var gameHostPacingKey='shar-frame-pacing',gameHostFramePacingMode=0;
try{gameHostFramePacingMode=localStorage.getItem(gameHostPacingKey)==='1'?1:0;}catch{}
gameHostEvidence.framePacing={requested:gameHostFramePacingMode,available:false,applied:null};
function gameHostGetFramePacing(){return gameHostFramePacingMode;}
function gameHostReadNativeFramePacing(){
  try{
    var module=globalThis.Module;
    if(typeof module?._shar_browser_get_frame_pacing!=='function')return null;
    var mode=module._shar_browser_get_frame_pacing();
    return mode===0||mode===1?mode:null;
  }catch{return null;}
}
function gameHostApplyFramePacing(){
  var module=globalThis.Module,supported=typeof module?._shar_browser_set_frame_pacing==='function';
  var evidence={requested:gameHostFramePacingMode,available:supported,applied:null};
  gameHostEvidence.framePacing=evidence;
  if(!gameHostEvidence.runtimeInitialized||!supported)return false;
  try{
    module._shar_browser_set_frame_pacing(gameHostFramePacingMode);
    evidence.applied=gameHostReadNativeFramePacing();
    return true;
  }catch(error){gameHostLog('Frame pacing could not be applied: '+(error.message||String(error)));return false;}
}
function gameHostSetFramePacing(mode){
  if(mode!==0&&mode!==1)throw new Error('Invalid browser frame pacing mode.');
  gameHostFramePacingMode=mode;
  try{localStorage.setItem(gameHostPacingKey,String(mode));}
  catch{gameHostLog('Frame pacing not saved. It still applies this time.');}
  gameHostApplyFramePacing();
}
// A BFCache hide freezes the page; dispose services only when the document really leaves.
function gameHostOnPageExit(callback,options){
  var listener=function(event){if(event.persisted)return;if(options?.once)removeEventListener('pagehide',listener);callback(event);};
  addEventListener('pagehide',listener);
}
var gameHostRafTicks=0,gameHostRafRequest=null,gameHostRafStopped=false;
function gameHostObserveRaf(){
  gameHostRafTicks=(gameHostRafTicks+1)>>>0;
  if(!gameHostRafStopped)gameHostRafRequest=requestAnimationFrame(gameHostObserveRaf);
}
if(typeof requestAnimationFrame==='function')gameHostRafRequest=requestAnimationFrame(gameHostObserveRaf);
gameHostOnPageExit(function(){
  gameHostRafStopped=true;
  if(gameHostRafRequest!==null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(gameHostRafRequest);
},{once:true});
addEventListener('pageshow',function(event){
  if(!event.persisted)return;
  var input=globalThis.Module?.sharBrowserInputHost;
  if(input){input.active=!document.hidden&&document.hasFocus();input.controllers?.focus(input.active&&!input.editing);input.resync?.();}
  globalThis.gameHostTouchControls?.refresh?.();globalThis.gameHostView?.fit?.();
});
function gameHostReadPresentedFrames(){
  try{
    var module=globalThis.Module;
    return typeof module?._shar_mod_graphics_presented_frames==='function'?{count:module._shar_mod_graphics_presented_frames()}:null;
  }catch{return null;}
}
function gameHostFormatCounterRate(rate){
  return rate?rate.rate.toFixed(1)+' (over '+(rate.windowMs/1000).toFixed(1)+' s)':'waiting';
}
var gameHostCounterWindowMs=2000,gameHostCounterLastRefresh=-Infinity;
var gameHostCounterTracks={game:{samples:[],previous:null,total:0},world:{samples:[],previous:null,total:0},presented:{samples:[],previous:null,total:0},raf:{samples:[],previous:null,total:0}};
function gameHostCounterRate(track,snapshot,key,now){
  var value=snapshot&&snapshot[key];
  if(!Number.isInteger(value)||value<0||value>4294967295)return null;
  if(track.previous!==null){
    var delta=(value-track.previous.value)>>>0;
    // A backward reset becomes a huge unsigned delta; genuine boundary wrap
    // remains a small delta. Restart only after an ambiguous counter jump.
    if(delta>2147483647){track.samples=[];track.total=0;}
    else track.total+=delta;
  }
  track.previous={value:value,time:now};
  track.samples.push({time:now,total:track.total});
  while(track.samples.length>2&&track.samples[1].time<=now-gameHostCounterWindowMs)track.samples.shift();
  var first=track.samples[0],elapsed=now-first.time;
  return elapsed>0?{rate:(track.total-first.total)*1000/elapsed,windowMs:elapsed}:null;
}
function gameHostRefreshCounterRates(){
  var now=performance.now();
  if(!Number.isFinite(now)||now-gameHostCounterLastRefresh<1000)return;
  gameHostCounterLastRefresh=now;
  var boot=typeof globalThis.sharReadBootPhase==='function'?sharReadBootPhase():null;
  var world=typeof globalThis.sharReadWorldState==='function'?sharReadWorldState():null;
  var gameRate=gameHostCounterRate(gameHostCounterTracks.game,boot,'frame',now);
  var worldRate=gameHostCounterRate(gameHostCounterTracks.world,world,'worlds',now);
  var presentRate=gameHostCounterRate(gameHostCounterTracks.presented,gameHostReadPresentedFrames(),'count',now);
  var rafRate=gameHostCounterRate(gameHostCounterTracks.raf,{count:gameHostRafTicks},'count',now);
  var nativePacing=gameHostReadNativeFramePacing();
  gameHostEvidence.frameRates={gameLoopFramesPerSecond:gameRate?gameRate.rate:null,worldUpdatesPerSecond:worldRate?worldRate.rate:null,
    presentedFramesPerSecond:presentRate?presentRate.rate:null,browserRafCadenceHz:rafRate?rafRate.rate:null,
    requestedFramePacing:gameHostFramePacingMode,nativeFramePacing:nativePacing,
    gameWindowMs:gameRate?gameRate.windowMs:0,worldWindowMs:worldRate?worldRate.windowMs:0,
    presentedWindowMs:presentRate?presentRate.windowMs:0,browserRafWindowMs:rafRate?rafRate.windowMs:0,sampledAtMs:now};
  document.getElementById('game-rates').textContent='Presented/s: '+gameHostFormatCounterRate(presentRate)+' · RAF/s: '+gameHostFormatCounterRate(rafRate)+' · Game/s: '+gameHostFormatCounterRate(gameRate)+' · World/s: '+gameHostFormatCounterRate(worldRate);
  if(document.getElementById('counter-details').open)document.getElementById('world-observer').textContent=JSON.stringify({rates:gameHostEvidence.frameRates,boot:boot,world:world},null,2);
}
setInterval(gameHostRefreshCounterRates,1000);
setInterval(function(){gameHostEvidence.heartbeat++;},100);
var gameHostConsoleOutput=new URLSearchParams(location.search).get('console')==='1';
var gameHostLogElement=document.getElementById('log');
var gameHostLogDetails=gameHostLogElement.closest('details');
var gameHostLogDirty=false,gameHostLogTimer=null,gameHostLogLastRender=-Infinity;
function gameHostScheduleLog(){
  if(!gameHostLogDetails.open||!gameHostLogDirty||gameHostLogTimer!==null)return;
  gameHostLogTimer=setTimeout(function(){
    gameHostLogTimer=null;
    if(!gameHostLogDetails.open||!gameHostLogDirty)return;
    gameHostLogElement.textContent=gameHostEvidence.lines.join('\n');
    gameHostLogDirty=false;gameHostLogLastRender=performance.now();
  },Math.max(0,250-(performance.now()-gameHostLogLastRender)));
}
gameHostLogDetails.addEventListener('toggle',gameHostScheduleLog);
function gameHostLog(message){var line=String(message);
if(line.includes('SHAR_SDK_EARLY_WAKE')){
  gameHostEvidence.sdkEarlyWakeRetryCount=(gameHostEvidence.sdkEarlyWakeRetryCount||0)+1;
  var retries=gameHostEvidence.sdkEarlyWakeRetries||(gameHostEvidence.sdkEarlyWakeRetries=[]);
  if(retries.length<128)retries.push({at:new Date().toISOString(),line:line});
}if(/SHAR_POC_(?:SHADER_FAILURE|FAILURE|NULL_STREAM|CT_UV|CT_COORD|CT_RECOVER|STREAM_NULL)|SHAR_LUCAS_(?:STARTUP|LIMIT|RUNTIME)_FAILURE|SHAR_SDK_VOID_QUEUE_FAULT|BROWSER_SPRITE_BEGIN_FAILED|BROWSER_FINAL_FRAME_GL_FAILURE|SHAR_MATRIX3_MISMATCH/.test(line)){if(!gameHostEvidence.graphicsFailures)gameHostEvidence.graphicsFailures=[];if(gameHostEvidence.graphicsFailures.length<128)gameHostEvidence.graphicsFailures.push({at:new Date().toISOString(),line:line});}gameHostEvidence.lines.push(line);if(gameHostEvidence.lines.length>1000)gameHostEvidence.lines.shift();gameHostLogDirty=true;gameHostScheduleLog();}
function gameHostStatus(state,message){if(gameHostEvidence.nativeFailure)return;if(gameHostEvidence.state==='failed'&&state!=='running')return;gameHostEvidence.state=state;if(state==='running')document.getElementById('status').setAttribute('role','status');globalThis.gameHostLoading?.status(state,message);document.getElementById('status').textContent=message;}
function gameHostFailure(error){globalThis.gameHostLoading?.fail(error);
  if(!gameHostEvidence.nativeFailure)Promise.resolve(globalThis.gameHostModLauncher?.cleanupLaunch?.()).catch(cleanupError=>gameHostLog('Launcher cleanup: '+cleanupError.message));if(!gameHostEvidence.errorDetails)gameHostEvidence.errorDetails=[];gameHostEvidence.errorDetails.push({at:new Date().toISOString(),name:error&&error.name||null,message:error&&error.message||String(error),stack:error&&error.stack||error&&error.error&&error.error.stack||null,type:typeof error,event:gameHostEvidence.lastErrorEvent||null});var message=error&&error.message?error.message:String(error);gameHostEvidence.errors.push(message);document.getElementById('start').disabled=true;if(gameHostEvidence.state==='failed'){gameHostLog(message);return;}gameHostEvidence.state='failed';document.getElementById('status').setAttribute('role','alert');document.getElementById('status').textContent='The game could not start: '+message;gameHostLog(message);}
// A game pthread exception is fatal even when unrelated page-service notices
// are recoverable. Keep this separate from anonymous reporting preferences.
function gameHostIsWasmException(error){
  try{return typeof WebAssembly==='object'&&typeof WebAssembly.Exception==='function'&&error instanceof WebAssembly.Exception;}catch{return false;}
}
function gameHostIsWasmStackOverflow(error){
  return error?.name==='RangeError'&&typeof error.stack==='string'&&/wasm-function\[\d{1,8}\]/.test(error.stack.slice(0,16384))&&/stack overflow|call stack size|too much recursion/i.test(String(error.message||'').slice(0,2048));
}
function gameHostIsNativeException(error){return error?.name==='RuntimeError'||gameHostIsWasmException(error)||gameHostIsWasmStackOverflow(error);}
function gameHostNativeDiagnostic(error){return gameHostIsWasmException(error)?{name:'WasmException',message:'runtime_error'}:error;}
function gameHostNativeCode(error){
  var text=typeof error?.message==='string'?error.message.slice(0,2048):'';
  return /out of memory|cannot enlarge memory|failed to grow|allocation failed|could not allocate memory|cannot allocate memory|maximum memory size exceeded|\boom\b/i.test(text)?'out_of_memory':/memory access out of bounds|out of bounds memory/i.test(text)?'memory_bounds':/unreachable/i.test(text)?'unreachable':/table.*bounds/i.test(text)?'table_bounds':/indirect call|function signature|function pointer/i.test(text)?'indirect_call':/divide by zero/i.test(text)?'integer_divide':/integer overflow/i.test(text)?'integer_overflow':/uninitialized element/i.test(text)?'uninitialized':/stack overflow|call stack size/i.test(text)?'stack_overflow':'runtime_error';
}
function gameHostRecordNativeDetail(error){
  if(!error)return;
  try{
    var detail=gameHostNativeDiagnostic(error),rows=gameHostEvidence.errorDetails||(gameHostEvidence.errorDetails=[]);
    if(rows.length>=64)rows.splice(0,rows.length-63);
    rows.push({at:new Date().toISOString(),name:String(detail?.name||'Unknown').slice(0,80),message:String(detail?.message||detail).slice(0,2048),stack:typeof detail?.stack==='string'?detail.stack.slice(0,8192):null});
    gameHostLog(String(detail?.message||detail).slice(0,2048));
  }catch{}
}
function gameHostNativeFailure(code,error){
  if(gameHostEvidence.nativeFailure){gameHostRecordNativeDetail(error);return;}
  gameHostEvidence.nativeFailure={code:code,at:new Date().toISOString()};
  if(Module){
    Module.noInitialRun=true;
    // Host-side teardown must not wait on an allocator lock abandoned by a
    // stopped game pthread. The document will be discarded on reload.
    try{Module._malloc=function(){return 0;};}catch{}
    try{Module._free=function(){};}catch{}
    try{Module.sharBrowserInputHost?.close();}catch{}
  }
  try{document.exitPointerLock?.();}catch{}
  gameHostRecordNativeDetail(error);
  try{globalThis.gameHostTouchControls?.close({releaseNative:false});}catch{}
  try{Promise.resolve(globalThis.gameHostStopAudio?.()).catch(error=>gameHostLog('Audio stopped after native failure.'));}catch{}
  try{gameHostFailure('The game stopped. Reload to continue.');}catch{}
  try{var rows=gameHostEvidence.errorDetails;if(rows?.length>64)rows.splice(0,rows.length-64);}catch{}
  gameHostEvidence.state='failed';document.getElementById('start').disabled=true;
  document.getElementById('status').setAttribute('role','alert');document.getElementById('status').textContent='The game stopped. Reload to continue.';
  var surface=globalThis.gameHostView?.view||document.getElementById('canvas').parentElement;
  if(!surface||document.getElementById('game-native-recovery'))return;
  var panel=document.createElement('section');panel.id='game-native-recovery';panel.setAttribute('role','alert');
  panel.style.cssText='position:absolute;inset:0;z-index:2147483647;display:grid;place-items:center;padding:24px;background:rgba(0,0,0,.9);color:white;text-align:center;overflow:auto';
  var box=document.createElement('div');box.style.cssText='max-width:28rem';
  var title=document.createElement('h2');title.textContent='Game stopped';
  var message=document.createElement('p');message.textContent='Reload to continue. Progress since the last save may be lost.';
  var reload=document.createElement('button');reload.type='button';reload.textContent='Reload game';reload.style.cssText='min-width:140px;min-height:44px;font:inherit';
  reload.addEventListener('click',function(){location.reload();});
  box.append(title,message,reload);panel.append(box);surface.append(panel);reload.focus({preventScroll:true});
}
function gameHostPageError(error){
  var message=error&&error.message?error.message:String(error);
  var rows=gameHostEvidence.pageErrors||(gameHostEvidence.pageErrors=[]);
  if(rows.length===64)rows.shift();
  rows.push({at:new Date().toISOString(),name:error&&error.name||null,message:message,event:gameHostEvidence.lastErrorEvent||null});
  gameHostLog('Browser service notice: '+message);
  globalThis.gameHostLoading?.note(error);
  if(!gameHostEvidence.started&&gameHostEvidence.state!=='failed')document.getElementById('status').textContent='A browser service hit a problem. If Start stays off, reload. See the development log.';
}
addEventListener('error',function(event){globalThis.gameHostRuntimeCrashes?.capture('trap',gameHostNativeDiagnostic(event.error||event));gameHostEvidence.lastErrorEvent={kind:'error',filename:event.filename,line:event.lineno,column:event.colno};if(gameHostIsNativeException(event.error)){gameHostNativeFailure(gameHostNativeCode(event.error),event.error);return;}gameHostPageError(event.error||event.message);});
addEventListener('unhandledrejection',function(event){globalThis.gameHostRuntimeCrashes?.capture('rejection',gameHostNativeDiagnostic(event.reason));gameHostEvidence.lastErrorEvent={kind:'unhandledrejection'};if(gameHostIsNativeException(event.reason)){gameHostNativeFailure(gameHostNativeCode(event.reason),event.reason);return;}gameHostPageError(event.reason);});
</script>
<script data-cfasync="false" type="importmap">{"imports":{"/runtime/":"/v/875682ef63f2cd50/runtime/"}}</script>
<script data-cfasync="false" type="module">
import {BrowserHalDevice} from '/v/875682ef63f2cd50/runtime/browser_hal_device.mjs';
import {installBrowserMovieNativeDevice} from '/v/875682ef63f2cd50/runtime/browser_movie_native.mjs';
// Diagnostics must never hold up launcher preparation or engine startup.
import('/v/875682ef63f2cd50/runtime/mods/runtime_crash_reports.mjs').then(({installRuntimeCrashReports})=>{
  try{
    globalThis.gameHostRuntimeCrashes=installRuntimeCrashReports({canvas:document.getElementById('canvas'),getModule:()=>Module,
      getState:()=>globalThis.gameHostBrowserPresence?.controller?.readCrashState?.()});
  }catch(error){gameHostLog('Runtime crash reporting unavailable: '+error.message);}
}).catch(error=>gameHostLog('Runtime crash reporting unavailable: '+error.message));

// B1 asset observations begin.
const gameHostAssetErrorPending=[];
function gameHostAssetError(resource,reason,status){
  try{
    if(globalThis.gameHostAssetErrors?.note)globalThis.gameHostAssetErrors.note(resource,reason,status);
    else if(gameHostAssetErrorPending.length<16)gameHostAssetErrorPending.push([resource,reason,status]);
  }catch{}
}
import('/v/875682ef63f2cd50/runtime/mods/asset_error_reports.mjs').then(({installAssetErrorReports})=>{
  globalThis.gameHostAssetErrors=installAssetErrorReports({pending:gameHostAssetErrorPending});
}).catch(()=>{});
// B1 asset observations end.

// Stage A loading timeline begins.
{
  let initialReportPreference=null;
  try{initialReportPreference=localStorage.getItem('shar-multiplayer-reports');}catch{}
  import('/v/875682ef63f2cd50/runtime/mods/loading_timeline.mjs').then(({installLoadingTimeline})=>{
    globalThis.gameHostLoadingTimeline=installLoadingTimeline({initialReportPreference});
  }).catch(()=>{});
}
// Stage A loading timeline ends.

const button=document.getElementById('start');
const gameHostAssetMetadataReady=(async()=>{
  const response=await fetch('/assets/transport.tsv',{cache:'no-store'}).catch(error=>{gameHostAssetError('transport_tsv','transport_failure');throw error;});
  if(!response.ok){gameHostAssetError('transport_tsv','declared_http_failure',response.status);throw new Error('Verified original asset metadata is unavailable ('+response.status+').');}
  const metadata=await response.text().catch(error=>{gameHostAssetError('transport_tsv','transport_failure');throw error;});
  if(!metadata||metadata.length>8*1024*1024||!metadata.endsWith('\n')){gameHostAssetError('transport_tsv','format_rejection');throw new Error('Original asset metadata has an invalid extent.');}
  gameHostEvidence.assetMetadataBytes=new TextEncoder().encode(metadata).byteLength;
  return metadata;
})();
gameHostAssetMetadataReady.catch(()=>{});
import {installBrowserLoadingScreen} from '/v/875682ef63f2cd50/runtime/mods/browser_loading_screen.mjs';
const canvas=document.getElementById('canvas');
globalThis.gameHostLoading=installBrowserLoadingScreen({canvas,
  getModule:()=>globalThis.Module,getRuntimeReady:()=>!!gameHostEvidence.runtimeInitialized,
  isMenuStartup:()=>gameHostNormalStartup,
  onEvidence:row=>{gameHostEvidence.loading=row;},
  onReady:result=>{
    if(gameHostEvidence.nativeFailure)return;
    const message=gameHostNormalStartup?'Game running.':'Level '+gameHostSelectedLevel+' running.';
    gameHostEvidence.loadingDismissal={...result,at:new Date().toISOString()};
    gameHostStatus('running',message);
    gameHostLog('Startup loading screen dismissed: '+result.reason+(result.presentationConfirmed?' (presentation confirmed)':' (safety valve; presentation unconfirmed)')+(result.recoveredFailure?' (startup failure recovered)':''));
    gameHostLog(message);
    if(result.reason==='runtime-safety-cap')document.getElementById('status').textContent=message+' Could not confirm startup. If blank, reload.';
    gameHostScrollPlayer();
    if(result.recoveredFailure&&!gameHostIsTextEntry(document.activeElement)&&!document.activeElement?.closest('dialog,[role=dialog]'))canvas.focus({preventScroll:true});
  }
});
import('/v/875682ef63f2cd50/runtime/mods/share_invite.mjs').then(({installShareInvite})=>installShareInvite({container:document.getElementById('share-invite-container')})).catch(error=>gameHostLog('Share links unavailable: '+(error.message||String(error))));
const {createBrowserControllerSupport}=await import('/v/875682ef63f2cd50/runtime/input/browser_controller_support.mjs');
const browserControllerSupport=createBrowserControllerSupport();
globalThis.gameHostControllers=browserControllerSupport;
// [s30] One navigator owns every multiplayer panel and text keyboard.
const [{installMultiplayerUIInput},{installMultiplayerUIKeyboard}]=await Promise.all([
  import('/v/875682ef63f2cd50/runtime/mods/multiplayer_ui_input.mjs'),import('/v/875682ef63f2cd50/runtime/mods/multiplayer_ui_keyboard.mjs')]);
let multiplayerKeyboard;
globalThis.gameHostMultiplayerUIInput=installMultiplayerUIInput({controllerService:browserControllerSupport,
  onTextEntry:target=>multiplayerKeyboard?.edit(target)});
globalThis.gameHostMultiplayerUIKeyboard=multiplayerKeyboard=installMultiplayerUIKeyboard({
  input:globalThis.gameHostMultiplayerUIInput});
const {installBrowserGameView}=await import('/v/875682ef63f2cd50/runtime/browser_game_view.mjs');
globalThis.gameHostView=installBrowserGameView({canvas,onError:error=>gameHostLog(error.message||String(error))});
// Touch controls: phones and tablets only, hidden while a controller is connected.
if(/[?&]touch=(?:1|on)(?:&|$)/i.test(location.search)||navigator.maxTouchPoints>0||matchMedia('(pointer: coarse)').matches){
  import('/v/875682ef63f2cd50/runtime/mods/browser_controller_panel.mjs').then(({touchControlsExpected})=>typeof touchControlsExpected==='function'?touchControlsExpected():true,()=>true).then(expected=>{
    if(!expected)return;
    return import('/v/875682ef63f2cd50/runtime/input/browser_touch_controls.mjs').then(({installBrowserTouchControls})=>{
    globalThis.gameHostTouchControls=installBrowserTouchControls({gameView:globalThis.gameHostView.view,viewController:globalThis.gameHostView,
      controllerService:browserControllerSupport,getModule:()=>globalThis.Module,
      isGameVisible:()=>!document.getElementById('game-session')?.hidden,
      isRuntimeReady:()=>!!gameHostEvidence.runtimeInitialized&&!globalThis.gameHostLoading?.active,
      onTouchUsed:()=>globalThis.gameHostControllerUx?.noteTouch?.(),
      onStatus:message=>gameHostLog(message),
      onDiagnostic:row=>{const rows=gameHostEvidence.touchJoystick||(gameHostEvidence.touchJoystick=[]);if(rows.length===64)rows.shift();rows.push(row);}});
    gameHostOnPageExit(()=>globalThis.gameHostTouchControls?.close(),{once:true});
    });
  }).catch(error=>gameHostLog('Touch controls unavailable: '+(error.message||String(error))));
}
const gameHostDisplayLimit=(()=>{let limit;return()=>{if(limit!==undefined)return limit;limit=8192;let gl;try{gl=document.createElement('canvas').getContext('webgl2');const dims=gl?.getParameter(gl.MAX_VIEWPORT_DIMS);if(dims&&dims[0]>0&&dims[1]>0)limit=Math.min(8192,dims[0],dims[1]);}catch(error){}finally{try{gl?.getExtension('WEBGL_lose_context')?.loseContext()}catch(e){}}return limit;};})();
globalThis.gameHostView.setLiveRender({active:()=>globalThis.gameHostLiveDisplay===true&&gameHostEvidence.runtimeInitialized===true&&gameHostEvidence.state!=='failed'&&typeof globalThis.Module?._shar_browser_display_request==='function',request:(width,height)=>globalThis.Module._shar_browser_display_request(width,height)===1,limit:gameHostDisplayLimit});
const browserModLauncherReady=import('/v/875682ef63f2cd50/runtime/mods/browser_mod_launcher.mjs').catch(error=>{gameHostAssetError('mod_launcher_module','unknown_error');throw error;}).then(({installBrowserModLauncher})=>installBrowserModLauncher({container:document.getElementById('mod-launcher-container'),catalogURL:'/v/875682ef63f2cd50/runtime/mods/browser_mod_catalog.json',capabilitiesURL:'/v/875682ef63f2cd50/runtime/mods/browser_mod_capabilities.json',optionsContainer:document.getElementById('launcher-options-container'),getFramePacing:gameHostGetFramePacing,setFramePacing:gameHostSetFramePacing,
displayBox:()=>{
  // The box the game will occupy: the stage before Start, the game view after.
  const stage=document.getElementById('game-session')?.hidden===false?document.getElementById('game-view'):document.getElementById('launcher-stage');
  const rect=stage?.getBoundingClientRect?.();
  return rect&&rect.width>0&&rect.height>0?{width:rect.width,height:rect.height}:null;
},
getVideoState:()=>{
  const module=globalThis.Module;
  const frames=module?._shar_mod_graphics_presented_frames?.();
  return {renderReady:Number.isInteger(frames)&&frames>0,
    renderWidth:canvas.width,renderHeight:canvas.height,
    msaaSamples:module?._shar_mod_graphics_msaa_samples?.(),
    presentedFPS:module?._shar_mod_graphics_presented_fps?.()};
},liveFilesEnabled:true,mainSaveNamespacesEnabled:true,customSaveDataEnabled:true,xboxGraphicsEnabled:true,nativeFeatures:{"lucasBillboardLimits":true,"lucasAllocationLimits":true,"lucasCharacterSupport":true,"lucasHeadlights":true,"lucasMissionSkipFailCounts":true,"lucasAudioConfiguration":true,"lucasCustomFiles":true,"lucasStatsText":true,"lucasPhonePreview":true,"lucasTrafficSupport":true,"lucasRoadBehaviour":true,"lucasCarSupport":true,"lucasShopSupport":true,"lucasBonusMissionSupport":true,"lucasInteriorConfiguration":true,"lucasCustomTriggerActions":true,"lucasBugFixes":true,"lucasBugFixesGUI":true,"lucasBugFixesMotion":true,"lucasBugFixesVehicle":true,"lucasBugFixesCameraPlatform":true,"lucasInactiveDynamicObjectCollisions":true,"lucasRewardLimits":true,"lucasRenderOwners":true,"lucasShaderOverrides":true,"lucasVideoOwners":true,"lucasPresentationOwners":true,"lucasAsfFirstSlice":true,"lucasAsfStage":true,"lucasAsfTraffic":true,"lucasAsfCharacter":true,"lucasAsfDisableTrigger":true,"lucasAsfConditional":true,"lucasAsfObjectives":true,"lucasAsfPassengers":true,"lucasOggVorbisSupport":true,"lucasLiveAlert":true,"lucasExtendedModSupport":true},codecOptions:{audio:{receiptSHA256:'d416ccaed710d521b324e802345d888cdfe2801058c8593bb982f997a012886d',baseURL:'/v/875682ef63f2cd50/runtime/mod-audio/'},bink:{moduleSha256:'5c20d242a2b2a5f19d5368f8d00ad2323015dd2bd30b34a9a2d0b53f8e668b2c',wasmSha256:'e80dc6dc086f690d458bd71fda6c5dbcf0bbd6154a678d73daa60faf340504aa',moduleURL:'/v/875682ef63f2cd50/runtime/bink/bink_decoder.mjs?v=5c20d242a2b2a5f19d5368f8d00ad2323015dd2bd30b34a9a2d0b53f8e668b2c',wasmURL:'/v/875682ef63f2cd50/runtime/bink/bink_decoder.wasm?v=e80dc6dc086f690d458bd71fda6c5dbcf0bbd6154a678d73daa60faf340504aa'}},originalTSV:gameHostAssetMetadataReady,onStatus:message=>gameHostLog(message)})).then(launcher=>(globalThis.gameHostModLauncher=launcher));
browserModLauncherReady.catch(error=>{gameHostRuntimeLoadFailure(error);gameHostLog('Browser launcher unavailable: '+error.message);});
const browserControllerPanelReady=Promise.all([
  browserModLauncherReady,import('/v/875682ef63f2cd50/runtime/mods/browser_controller_panel.mjs')
]).then(([launcher,{installBrowserControllerPanel,installBrowserControllerUx}])=>{
  const controllerPanel=installBrowserControllerPanel({container:launcher.controllerContainer,
    service:browserControllerSupport,onStatus:message=>gameHostLog(message)});
  controllerPanel.card.append(document.getElementById('shar-button-style').parentElement);
  controllerPanel.panel.open=false;
  globalThis.gameHostControllerPanel=controllerPanel;
  // Toasts, controller Start/navigation, Controller-only filtering and native
  // prompt hints. These page listeners precede the native input host's own.
  try{
    if(typeof installBrowserControllerUx==='function')globalThis.gameHostControllerUx=installBrowserControllerUx({
      service:browserControllerSupport,panel:controllerPanel,canvas,startButton:document.getElementById('start'),
      isStarted:()=>!!gameHostEvidence.started,isRunning:()=>gameHostEvidence.state==='running',
      isRuntimeReady:()=>!!gameHostEvidence.runtimeInitialized,getStartupState:()=>gameHostEvidence.state,
      isGameVisible:()=>!document.getElementById('game-session')?.hidden,
      onStatus:message=>gameHostLog(message)});
  }catch(error){gameHostLog('Controller helpers unavailable: '+(error.message||String(error)));}
  return controllerPanel;
});
browserControllerPanelReady.catch(error=>gameHostLog('Controller settings unavailable: '+error.message));
gameHostOnPageExit(()=>{
  globalThis.gameHostControllerUx?.dispose();
  globalThis.gameHostControllerPanel?.dispose();
  globalThis.Module?.sharBrowserInputHost?.close();
  globalThis.gameHostMultiplayerUIKeyboard?.dispose();
  globalThis.gameHostMultiplayerUIInput?.dispose();
},{once:true});
const browserMultiplayerStartMenuReady=import('/v/875682ef63f2cd50/runtime/mods/multiplayer_start_menu.mjs').then(({installMultiplayerStartMenu})=>installMultiplayerStartMenu({
  container: document.getElementById('mod-launcher-container'),runtimeContainer:()=>document.getElementById('runtime-tools'),onStatus:message=>gameHostLog(message)
}));
browserMultiplayerStartMenuReady.catch(error=>gameHostLog('Online setup unavailable: '+error.message));

// Optional: files the engine has queued are fetched before it asks for them.
const gameHostAssetPrefetchReady=import('/v/875682ef63f2cd50/runtime/mods/browser_asset_prefetch.mjs').catch(error=>{gameHostAssetError('asset_prefetch_module','unknown_error');throw error;});
gameHostAssetPrefetchReady.catch(()=>{});
let assets;
let browserModAudioDevice;
let browserModEngineCommitted=false;
let browserModLaunch=null;
globalThis.gameHostStopAudio=()=>{const device=browserModAudioDevice;browserModAudioDevice=null;try{device?.masterGain?.disconnect();}catch{}return device?.close();};
// Idle game voices stay outside the rendered graph. The original engine keeps a
// pool of sound buffers for everything it has played; a PC driver mixes only the
// playing ones, but Chrome renders every connected AudioWorklet voice each 5.3 ms
// block, so the audio thread's work grew for the whole session. A disconnected
// voice is not rendered and still applies its uploads and controls. It is
// reconnected before its play command and disconnected once it has stayed
// stopped, with no control in flight, for half a second.
// Chrome drops past AudioParam events only for rendered nodes, and the engine
// sets volume, pan and position on idle 3D voices every frame. While a voice is
// disconnected the latest volume, pan, position, Doppler rate and focus are
// held, not scheduled, and applied when it is reconnected.
function installIdleAudioVoices(device){
  if(!device?.buffers||!device.masterGain||device.idleVoices)return;
  const attached=new Set(),idleSince=new Map(),held=new Map(),output=device.masterGain;
  const createBuffer=device.createBuffer.bind(device),command=device.command.bind(device),release=device.release.bind(device),close=device.close.bind(device),
    applySpatial=device.applySpatial.bind(device),post=device.post.bind(device),updateFocus=device.updateFocus.bind(device);
  const attach=buffer=>{if(!buffer?.focusGain||attached.has(buffer))return;idleSince.delete(buffer);
    try{buffer.focusGain.connect(output);}catch{return;}
    attached.add(buffer);const hold=held.get(buffer);held.delete(buffer);
    if(hold){if(hold.volume!==undefined)command(buffer.id,'volume',hold.volume);if(hold.pan!==undefined)command(buffer.id,'pan',hold.pan);
      if(hold.spatial)applySpatial(buffer,hold.spatial);else if(hold.frequency)post(buffer,'frequency',device.effectiveFrequency(buffer));}
    device.updateFocus();};
  const detach=buffer=>{attached.delete(buffer);idleSince.delete(buffer);if(!held.has(buffer))held.set(buffer,{});try{buffer.focusGain.disconnect(output);}catch{}};
  // Shared state block words 1 and 2: last control sequence applied, and status.
  const busy=buffer=>{const state=device.blockState?.(buffer);
    if(state)return (Atomics.load(state.words,state.at+1)>>>0)!==buffer.gateIssued||(Atomics.load(state.words,state.at+2)&1)!==0;
    return (buffer.status&1)!==0;};
  const range={volume:[-10000,0],pan:[-10000,10000]};
  device.createBuffer=(id,options)=>{const created=createBuffer(id,options);const buffer=created&&device.buffers.get(id);if(buffer?.focusGain){attached.add(buffer);detach(buffer);}return created;};
  device.command=(id,type,value,gate)=>{const buffer=device.buffers.get(id),hold=buffer&&held.get(buffer);
    if(type==='play')attach(buffer);
    else if(hold&&range[type]&&device.acceptingCommands&&!buffer.primary&&Number.isFinite(value)&&value>=range[type][0]&&value<=range[type][1]){hold[type]=value;return true;}
    return command(id,type,value,gate);};
  device.applySpatial=(buffer,params)=>{const hold=held.get(buffer);if(!hold)return applySpatial(buffer,params);buffer.spatialState=params;hold.spatial=params;};
  device.post=(buffer,type,value,transfer,gate)=>{const hold=type==='frequency'&&held.get(buffer);if(!hold)return post(buffer,type,value,transfer,gate);hold.frequency=true;return true;};
  device.updateFocus=()=>{const all=device.buffers;if(!held.size)return updateFocus();
    device.buffers=new Map([...all].filter(([,buffer])=>!held.has(buffer)));try{return updateFocus();}finally{device.buffers=all;}};
  device.release=id=>{const buffer=device.buffers.get(id);if(buffer){attached.delete(buffer);idleSince.delete(buffer);held.delete(buffer);}return release(id);};
  const timer=setInterval(()=>{const now=performance.now();for(const buffer of attached){
    if(device.buffers.get(buffer.id)!==buffer){attached.delete(buffer);idleSince.delete(buffer);continue;}
    if(busy(buffer)){idleSince.delete(buffer);continue;}
    const since=idleSince.get(buffer);if(since===undefined)idleSince.set(buffer,now);else if(now-since>=500)detach(buffer);}},250);
  device.close=()=>{clearInterval(timer);held.clear();return close();};
  device.idleVoices={attached:()=>attached.size,held:()=>held.size,total:()=>device.buffers.size};
}
async function prepare(){
  const {config:gameHostPreparedConfig,accepted:gameHostPreparedAccepted}=await gameHostFetchBuildConfig();if(!gameHostPreparedAccepted)return;
  if(!globalThis.isSecureContext)throw new Error('This game needs HTTPS (or localhost).');
  if(!crossOriginIsolated||typeof SharedArrayBuffer!=='function')throw new Error('This tab cannot share memory. Reload the page.');
  if(typeof Worker!=='function'||typeof Atomics!=='object')throw new Error('This browser lacks game workers. Try a newer browser.');
  if(typeof MessageChannel!=='function')throw new Error('This browser lacks worker messaging. Try a newer browser.');
  try{const memory=new WebAssembly.Memory({initial:1,maximum:2,shared:true});if(!(memory.buffer instanceof SharedArrayBuffer))throw new Error('Memory is not shared');}
  catch(error){throw new Error('Shared WebAssembly memory is unavailable: '+String(error));}
  const config=gameHostPreparedConfig;
  if(config.graphicsOwner!=='main'&&config.graphicsOwner!=='application')throw new Error('The game build has an unknown graphics owner.');
  gameHostEvidence.graphicsOwner=config.graphicsOwner;
  if(config.graphicsOwner==='application'&&(typeof OffscreenCanvas!=='function'||!canvas.transferControlToOffscreen))throw new Error('This game build requires browser canvas transfer support.');
  const probe=document.createElement('canvas').getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false});
  if(!probe)throw new Error('WebGL 2 is unavailable.');
  const release=probe.getExtension('WEBGL_lose_context');if(release)release.loseContext();
  if(!globalThis.SharBrowserSave){gameHostAssetError('browser_save_js','unknown_error');throw new Error('Save storage did not load.');}
  assets=await gameHostAssetMetadataReady;
  if(gameHostEvidence.state==='failed')return;
  await browserMultiplayerStartMenuReady;
  await browserModLauncherReady;
  await browserControllerPanelReady;
  if(gameHostUpdateAvailable)return;
  gameHostStatus('ready','Ready to start.');button.disabled=false;
}
button.addEventListener('click',async()=>{
  if(gameHostEvidence.started||gameHostEvidence.state==='failed')return;
  if(gameHostUpdateAvailable){gameHostReleaseChanged();return;}
  gameHostEvidence.started=true;button.disabled=true;globalThis.gameHostLoading.begin();gameHostShowGame();
  try{
    gameHostApplyStartupSelection();
    gameHostStatus('audio','Enabling sound…');
    // Original SoundNucleus's primary output requests 24,000 Hz. A different
    // actual device rate would make the original HAL format request fail.
    const device=await BrowserHalDevice.create({sampleRate:24000});
    browserModAudioDevice=device;
    installIdleAudioVoices(device);
    if(device.context.sampleRate!==24000)throw new Error('This device cannot play 24,000 Hz audio.');
    gameHostEvidence.audioSampleRate=device.context.sampleRate;
    gameHostStatus('mods','Preparing options…');
    const launcher=await browserModLauncherReady;
    const launch=await launcher.prepareLaunch({
      originalTSV:assets,startupArgs:gameHostStartupArguments,
      onLiveFatal:error=>gameHostFailure('Live mod file service failed: '+error.message),
      onLiveDiagnostics:row=>{const rows=gameHostEvidence.liveLuaDiagnostics||(gameHostEvidence.liveLuaDiagnostics=[]);if(rows.length===256)rows.shift();rows.push(row);}
    });
    browserModLaunch=launch;
    // Live display: with the automatic display the game renders at its view's size and follows it.
    globalThis.gameHostLiveDisplay=launch.display==='auto';
    let liveGeneration=0;
    if(launch.liveLua){while(!liveGeneration)liveGeneration=crypto.getRandomValues(new Uint32Array(1))[0];}
    if(launch.liveLua&&typeof launch.liveLua.attachGameChannel!=='function')throw new Error('Invalid live Lua service.');
    const configPaths=new Set(['/shar-mod-graphics.cfg','/shar-mod-input.cfg','/shar-mod-gameplay.cfg','/shar-mod-qol.cfg','/shar-mod-coins.cfg','/shar-startup.cfg','/shar-mod-world.cfg','/shar-mod-save-policy.cfg','/shar-mod-analogue-speedometer.cfg','/shar-mod-custom-save-data.cfg','/shar-lucas-config-v1.json']);
    const seenConfigPaths=new Set();
    for(const file of launch.configFiles){
      if(!configPaths.has(file.path)||seenConfigPaths.has(file.path)||typeof file.text!=='string'||new TextEncoder().encode(file.text).byteLength>(file.path==='/shar-lucas-config-v1.json'?2097152:65536))throw new Error('Invalid launcher startup configuration.');
      seenConfigPaths.add(file.path);
    }
    gameHostEvidence.modLaunch={nativeConfigurationProvenance:launch.nativeConfigurationProvenance||[],enabled:launcher.modsEnabled,launchId:launch.launchId||null,assetBaseURL:launch.baseURL,metadataBytes:new TextEncoder().encode(launch.metadataTSV).byteLength,configFiles:launch.configFiles.map(file=>file.path),arguments:launch.arguments.slice(),resolvedMods:launch.resolvedMods?.map(mod=>({id:mod.id,name:mod.name}))||[]};
    gameHostAssetPrefetchReady.then(({installAssetPrefetch})=>{const nativeConfig=launch.configFiles.find(file=>/^\/shar-lucas-config-v\d+\.json$/.test(file.path));globalThis.gameHostAssetPrefetch?.close();globalThis.gameHostAssetPrefetch=installAssetPrefetch({metadataTSV:launch.metadataTSV,baseURL:launch.baseURL,customFiles:nativeConfig?JSON.parse(nativeConfig.text).features?.CustomFiles||{}:{},options:globalThis.gameHostAssetPrefetchOptions,onLog:gameHostLog});}).catch(error=>gameHostLog('Asset prefetch unavailable: '+error.message));
    try{
      globalThis.gameHostWorldStreaming?.close();
      const {installWorldStreaming}=await import('/v/875682ef63f2cd50/runtime/mods/browser_world_streaming_host.mjs').catch(error=>{gameHostAssetError('world_streaming_module','unknown_error');throw error;});
      const nativeConfig=launch.configFiles.find(file=>/^\/shar-lucas-config-v\d+\.json$/.test(file.path));
      globalThis.gameHostWorldStreaming=await installWorldStreaming({metadataTSV:launch.metadataTSV,
        customFiles:nativeConfig?JSON.parse(nativeConfig.text).features?.CustomFiles||{}:{},
        getState:()=>globalThis.gameHostBrowserPresence?.controller?.readStreamingState?.()});
    }catch(error){gameHostLog('World byte warming unavailable: '+error.message);}
    gameHostStatus('movies','Preparing movies…');
    await installBrowserMovieNativeDevice({manifestURL:new URL('/movies/manifest.json',location.href),baseURL:new URL('/movies/',location.href),audioContext:device.context});
    gameHostEvidence.movieDeviceReady=globalThis.SharBrowserMovies.ready;
    gameHostStatus('online','Preparing online play…');
    await (await browserMultiplayerStartMenuReady).prepareForGame();
    Module={canvas,sharBrowserControllerSupport:browserControllerSupport,arguments:launch.arguments.slice(),sharLiveLua:launch.liveLua||null,
      sharLiveLuaStartupFatal:error=>{gameHostFailure('Live mod startup failed: '+error.message);Promise.resolve(globalThis.gameHostModLauncher?.cleanupLaunch?.()).catch(cleanupError=>gameHostLog(cleanupError.message));},
      preRun:[function(){
        Module.FS.writeFile('/browser-assets.tsv',launch.metadataTSV);
        const versions=launch.customSaveVersions??'';
        if(typeof versions!=='string'||new TextEncoder().encode(versions).byteLength>65535||versions.includes('\0'))throw new Error('Invalid live mod version metadata.');
        Module.FS.writeFile('/browser-live-mod-versions.tsv',versions);
        if(launch.liveLua){
          const handlers=launch.handlerIndex??launch.liveLua.handlerIndex;
          if(typeof handlers!=='string'||handlers.length>4194304)throw new Error('Invalid live Lua handler metadata.');
          Module.FS.writeFile('/browser-mod-handlers.tsv',handlers);
          Module.FS.writeFile('/browser-original-assets.tsv',assets);
          Module.FS.writeFile('/shar-live-files.cfg','enabled=1\ngeneration='+liveGeneration+'\noriginal-base=/assets/\n');
        }
        if(launch.baseURL!=='/assets/')Module.FS.writeFile('/browser-assets-base-url.txt',launch.baseURL);
        for(const file of launch.configFiles)Module.FS.writeFile(file.path,file.text);
        gameHostLog('Verified asset metadata and selected launcher startup requests installed.');
      }],
      print:function(line){gameHostLog(line);if(gameHostConsoleOutput)console.log(line);},
      printErr:function(line){gameHostLog(line);console.error(line);},
      onAbort:function(reason){Module.sharBrowserInputHost?.close();gameHostFailure('Game stopped: '+reason);},
      onExit:function(code){Module.sharBrowserInputHost?.close();gameHostEvidence.exitCode=code;Promise.resolve(globalThis.gameHostModLauncher?.cleanupLaunch?.()).catch(cleanupError=>gameHostLog('Launcher cleanup: '+cleanupError.message));if(code!==0)gameHostFailure('Game exited with code '+code);else gameHostStatus('exited','Game exited.');},
      onSaveStorageError:function(error){gameHostFailure('Saves could not load: '+error.message);},
      onRuntimeInitialized:function(){gameHostEvidence.runtimeInitialized=true;gameHostApplyFramePacing();gameHostStatus('starting','Starting the original game…');if(gameHostEvidence.state!=='failed')canvas.focus({preventScroll:true});}
    };
    SharBrowserSave.attachToModule(Module,{namespace:launch.saveNamespace||'pc',mainIdentity:launch.mainIdentity||undefined,onStatus:function(status){gameHostEvidence.saveState=status.state;if(status.state==='hydrating')gameHostStatus('saves','Loading saved progress…');}});
    gameHostStatus('configuration','Applying Connected Map settings…');
    await launch.installRuntime?.(Module,{
      audioContext:device.context,heap:()=>globalThis.HEAPU8,liveGeneration,
      onFatal:error=>{gameHostFailure('Native mod startup failed: '+error.message);Promise.resolve(launcher.cleanupLaunch()).catch(cleanupError=>gameHostLog(cleanupError.message));},
      onEvidence:row=>{const rows=gameHostEvidence.nativeModStartup||(gameHostEvidence.nativeModStartup=[]);if(rows.length===256)rows.shift();rows.push(row);}
    });
    try{
      // This non-modular Emscripten build publishes growing heap views globally.
      // Keep the adapter bound to this Module and resolve its current view.
      Object.defineProperty(Module,'HEAPU8',{get:()=>globalThis.HEAPU8});
      const {installBrowserMultiplayerLauncher,prepareBrowserPresenceIdentity}=await import('/v/875682ef63f2cd50/runtime/mods/browser_multiplayer_launcher.mjs');
      const {installBrowserMultiplayerLauncherV3}=await import('/v/875682ef63f2cd50/runtime/mods/browser_multiplayer_launcher_v3.mjs');
      const assetHash=await prepareBrowserPresenceIdentity(launch.metadataTSV);
      const startMenu=await browserMultiplayerStartMenuReady;
      const presenceInitialized=Module.onRuntimeInitialized;
      Module.onRuntimeInitialized=function(){
        presenceInitialized?.call(this);
        try{
      globalThis.gameHostBrowserPresence=installBrowserMultiplayerLauncherV3({container:document.getElementById('runtime-tools'),module:Module,assetHash,startMenu,onStatus:message=>gameHostLog(message)});
        }catch(error){startMenu.showUnavailable(error);gameHostLog('Online controls unavailable: '+(error.message||String(error)));}
      };
    }catch(error){browserMultiplayerStartMenuReady.then(menu=>menu.showUnavailable(error)).catch(()=>{});gameHostLog('Multiplayer controls are unavailable: '+(error.message||String(error)));}
    // Load the genuine executable only after main-thread devices are ready.
    // Its normal Emscripten startup waits on SAVE hydration's run dependency
    // before creating the application pthread; no callMain export is needed.
    if(!await gameHostCheckForUpdate({required:true}))throw new Error('Update ready. Reload to update.');
    launcher.lockForLaunch();
    gameHostShowGame();
    // Wrap after device/save hooks; keep the controller overlay's exact anchor.
    const gameHostOnAbort=Module.onAbort;
    Module.onAbort=function(reason){
      globalThis.gameHostRuntimeCrashes?.capture('abort',{message:typeof reason==='string'?reason:reason?.message,stack:reason?.stack||new Error().stack});
      gameHostNativeFailure('abort');
      return gameHostOnAbort.call(this,reason);
    };
    browserModEngineCommitted=true;
    gameHostStatus('loading','Loading engine…');
    await new Promise((resolve,reject)=>{const script=document.createElement('script');script.addEventListener("error",()=>gameHostAssetError('game_js','unknown_error'),{once:true});gameHostEngineLaunched=true;script.src='/v/875682ef63f2cd50/game.js';script.onload=resolve;script.onerror=()=>{gameHostReleaseChanged();reject(new Error('Game files are missing.'));};document.body.append(script);});
  }catch(error){
    gameHostRuntimeLoadFailure(error);
    try{await globalThis.gameHostModLauncher?.cleanupLaunch?.();}catch(cleanupError){gameHostLog('Launcher cleanup: '+cleanupError.message);}
    browserModLaunch=null;
    if(browserModEngineCommitted){gameHostFailure(error);return;}
    if(browserModAudioDevice){try{await browserModAudioDevice.close();}catch{}browserModAudioDevice=null;}
    gameHostEvidence.started=false;button.disabled=gameHostUpdateAvailable;gameHostLevelSelect.disabled=false;gameHostHideGame();
    gameHostStatus('ready','Launcher startup could not be prepared: '+error.message+'. Change the options and try again.');
    gameHostLog('Launcher preparation: '+error.message);
  }
});
prepare().catch(gameHostFailure);
</script>
</body></html>
