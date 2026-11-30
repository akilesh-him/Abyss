<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script>document.documentElement.className = "js"</script>
<title>No One Lives Forever, in your browser</title>
<script src="/assets/analytics.js" defer></script>
<script src="/assets/updates.js" defer></script>
<meta name="description" content="Play No One Lives Forever, the 1960s spy classic from 2000, in your browser. Every mission, the Game of the Year extras, nothing to install. Plays with a keyboard and mouse, touch or a controller.">
<meta name="theme-color" content="#2a2566">
<meta property="og:title" content="No One Lives Forever, in your browser">
<meta property="og:description" content="The 1960s spy classic from 2000. Every mission, nothing to install.">
<meta property="og:image" content="https://playnolf.com/assets/img/splash.webp">
<meta property="og:url" content="https://playnolf.com/">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="https://playnolf.com/">
<!-- lang:head -->
<link rel="alternate" hreflang="en" href="https://playnolf.com/">
<link rel="alternate" hreflang="de" href="https://playnolf.com/de/">
<link rel="alternate" hreflang="fr" href="https://playnolf.com/fr/">
<link rel="alternate" hreflang="es" href="https://playnolf.com/es/">
<link rel="alternate" hreflang="it" href="https://playnolf.com/it/">
<link rel="alternate" hreflang="ru" href="https://playnolf.com/ru/">
<link rel="alternate" hreflang="x-default" href="https://playnolf.com/">
<meta property="og:locale" content="en_US">
<meta property="og:locale:alternate" content="de_DE">
<meta property="og:locale:alternate" content="fr_FR">
<meta property="og:locale:alternate" content="es_ES">
<meta property="og:locale:alternate" content="it_IT">
<meta property="og:locale:alternate" content="ru_RU">
<!-- /lang:head -->
<script type="application/ld+json">{"@context": "https://schema.org", "@graph": [{"@type": "WebSite", "@id": "https://playnolf.com/#site", "name": "Play NOLF", "url": "https://playnolf.com/", "inLanguage": "en", "publisher": {"@type": "Organization", "name": "Brightwork Digital", "url": "https://brightworkdigital.co"}}, {"@type": "VideoGame", "name": "The Operative: No One Lives Forever", "alternateName": "NOLF", "url": "https://playnolf.com/", "inLanguage": "en", "sameAs": "https://en.wikipedia.org/wiki/The_Operative:_No_One_Lives_Forever", "datePublished": "2000-11-10", "author": {"@type": "Organization", "name": "Monolith Productions"}, "publisher": {"@type": "Organization", "name": "Fox Interactive"}, "genre": "First-person shooter", "gamePlatform": ["Web browser", "Windows"], "playMode": "SinglePlayer", "isAccessibleForFree": true}]}</script>
<link rel="icon" href="/assets/img/cate-icon.png">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="NOLF 1">
<link rel="preload" href="/assets/fonts/bowlbyone.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/video/montage-poster.webp" as="image">
<style>
@font-face { font-family: "Bowlby One"; src: url(/assets/fonts/bowlbyone.woff2) format("woff2"); font-display: swap; }
/* Palette sampled from the retail menu art: MENU/SPRTEX/WEAPONBACKGROUND.dtx and BRIEFINGBACKGROUND.dtx (cobalt, marigold, amber, sunflower),
   MENU/SPRTEX/LOADING3A.dtx (lime), MENU/ART/SPLASH.pcx (indigo, splash yellow, orange). */
:root {
  --cobalt: #338ed8; --marigold: #efa307; --amber: #f5ba3b; --sunflower: #fdcb5e; --lime: #acca52; --olive: #6f8526;
  --indigo: #393383; --indigo-deep: #2a2566; --night: #17143d; --lilac: #d6d2f8; --splash-yellow: #f7dd1a; --orange: #e37206;
  --ink: #000; --white: #fff; --cyan: #44e4ff;
  --sat: env(safe-area-inset-top, 0px); --sar: env(safe-area-inset-right, 0px); --sab: env(safe-area-inset-bottom, 0px); --sal: env(safe-area-inset-left, 0px);
  --display: "Bowlby One", "Arial Black", Impact, sans-serif;
  --text: Verdana, Tahoma, "DejaVu Sans", sans-serif;
  --typed: "Courier New", Courier, monospace;
}
* { box-sizing: border-box; }
html { scroll-padding-top: 16px; }
body {
  margin: 0; padding: 0 var(--sar) var(--sab) var(--sal); color: var(--white); font: 15px/1.6 var(--text); -webkit-text-size-adjust: 100%;
  cursor: url(/assets/img/cursor.png) 1 1, auto;
  /* The game's menu: a cobalt field with marigold and sunflower rings rising from the right edge. Fixed, as the backgrounds of 2000 were. */
  background: var(--cobalt) radial-gradient(circle at 104% 62%, #ffd45e 0 18vmax, var(--amber) 18vmax 25vmax, var(--marigold) 25vmax 32vmax, transparent 32vmax) fixed;
}
a { color: inherit; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
img { display: block; max-width: 100%; height: auto; }
[hidden] { display: none !important; }
.sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.skip { position: absolute; left: 16px; top: -100px; z-index: 9; background: var(--sunflower); color: var(--ink); padding: 10px 14px; font-weight: bold; }
.skip:focus { top: 16px; }

/* The site: a fixed-width page on the background, bevelled like a window of the day, with the game's hard menu shadow. */
.site {
  max-width: 1280px; margin: 24px auto 40px; background: var(--indigo-deep);
  border: 2px solid; border-color: #8a83e0 #0d0b26 #0d0b26 #8a83e0; outline: 1px solid var(--ink);
  box-shadow: 10px 10px 0 rgba(0, 0, 0, .35);
}

/* Masthead and navigation */
.top { display: flex; align-items: center; justify-content: space-between; gap: 12px 24px; flex-wrap: wrap; padding: 10px 20px; background: var(--night); border-bottom: 2px solid var(--ink); }
.wordmark img { display: inline-block; width: 32px; height: 32px; margin-right: 10px; vertical-align: -8px; image-rendering: pixelated; }
.wordmark { font: 22px/1 var(--display); color: var(--splash-yellow); text-decoration: none; letter-spacing: .01em; }
.top .menu { display: none; }
.top nav ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.bevel {
  display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; padding: 0 14px;
  background: var(--sunflower); color: var(--ink); font: bold 13px/1 var(--text); text-decoration: none;
  border: 2px solid; border-color: #fff3c9 #8a5f00 #8a5f00 #fff3c9; outline: 1px solid var(--ink);
}
.bevel:hover { background: #ffdc85; }
nav .bevel:not(.go) { background: #2c2770; color: var(--sunflower); border-color: #5f58c4 #0d0b26 #0d0b26 #5f58c4; }
nav .bevel:not(.go):hover { background: #3a348a; }
.bevel.go { background: #8fd3fb; border-color: #e1f4ff #2a6f9c #2a6f9c #e1f4ff; }
.bevel.go:hover { background: #b5e3fd; }
/* The masthead stays put, as a navigation frame did */
/* (--head: the header's real height, set by the menu script) */
@media (min-width: 701px) and (pointer: fine), (min-width: 861px) and (min-height: 600px) { .masthead { position: sticky; top: 0; z-index: 8; } html { scroll-padding-top: max(104px, calc(var(--head, 0px) + 8px)); } .mission { scroll-margin-top: max(110px, calc(var(--head, 0px) + 14px)); } }
.bevel:active { border-color: #8a5f00 #fff3c9 #fff3c9 #8a5f00; }

/* Bulletin ticker */
.ticker { overflow: hidden; background: var(--ink); color: var(--sunflower); font: bold 14px/36px var(--typed); white-space: nowrap; border-bottom: 2px solid var(--ink); }
.ticker { position: relative; }
.ticker::before, .ticker::after { content: ""; position: absolute; z-index: 1; top: 0; bottom: 0; width: 40px; pointer-events: none; }
.ticker::before { left: 0; background: linear-gradient(90deg, var(--ink), transparent); }
.ticker::after { right: 0; background: linear-gradient(270deg, var(--ink), transparent); }
.ticker div { display: inline-flex; animation: tick 45s 3s linear 2; }
.ticker p { margin: 0; padding: 0 3em 0 16px; }
.ticker:hover div { animation-play-state: paused; }
@keyframes tick { to { transform: translateX(-50%); } }

/* Hero: a 1960s television (walnut cabinet, rounded glass, a control panel with a speaker grille and two knobs) playing the montage, Play beside it
   on the menu's lime panel. Drawn in CSS; the knobs are real buttons: Picture pauses the reel, Sound unmutes it (and fades the music out). */
.hero { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 40px; align-items: center; padding: 34px 40px 30px 32px; border-bottom: 2px solid var(--ink);
  background: var(--cobalt) radial-gradient(circle at 112% 58%, #ffd45e 0 190px, var(--amber) 190px 290px, var(--marigold) 290px 390px, transparent 390px); }
.tv { margin: 0; position: relative; filter: drop-shadow(8px 8px 0 rgba(0, 0, 0, .35)); }
.cabinet {
  --wood: #6a3b1c; display: grid; grid-template-columns: minmax(0, 1fr) 112px; gap: 16px; padding: 20px 18px 22px 22px; border-radius: 22px 22px 16px 16px;
  background: repeating-linear-gradient(88deg, rgba(255, 220, 170, .06) 0 2px, transparent 2px 9px, rgba(40, 15, 0, .12) 9px 11px, transparent 11px 23px),
    radial-gradient(ellipse 120% 70% at 30% 0%, #9a5f33, transparent 60%), linear-gradient(#7b4520, #4a250d);
  border: 2px solid #2b1306; box-shadow: inset 0 2px 0 rgba(255, 210, 160, .35), inset 0 -3px 0 rgba(0, 0, 0, .35);
}
.bezel { padding: 14px; border-radius: 26px; background: linear-gradient(145deg, #3a3631, #141210 60%, #2a2622); box-shadow: inset 0 0 0 2px #c9b48a, inset 0 0 0 4px #1b1916; }
.screen { position: relative; width: clamp(320px, min(44vw, 100vw - 700px), 600px); max-width: 100%; aspect-ratio: 4 / 3; border-radius: 9% / 12%; overflow: hidden; background: #050410; box-shadow: 0 0 0 2px #000; }
.screen img, .screen video { display: block; width: 100%; height: 100%; object-fit: cover; }
.screen > :first-child { animation: power .7s cubic-bezier(.2, .8, .2, 1) both; }
.screen::after { /* scanlines, the curve of the glass and its sheen */
  content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
  background: radial-gradient(ellipse 60% 40% at 28% 18%, rgba(255, 255, 255, .13), transparent 70%),
    repeating-linear-gradient(transparent 0 2px, rgba(0, 0, 0, .14) 2px 3px), radial-gradient(ellipse at center, transparent 58%, rgba(0, 0, 0, .55));
  box-shadow: inset 0 0 30px rgba(0, 0, 0, .7);
}
@keyframes power { 0% { transform: scale(1, .004); filter: brightness(6); } 45% { transform: scale(1, .004); filter: brightness(6); } 100% { transform: none; filter: none; } }
.side { display: grid; grid-template-rows: auto auto auto 1fr; justify-items: center; gap: 14px; padding: 12px 8px; border-radius: 12px; background: linear-gradient(#d9cfb4, #b9ab88); border: 2px solid #2b1306; box-shadow: inset 0 1px 0 #f4eddb; }
.grille { width: 100%; min-height: 70px; border-radius: 6px; border: 2px solid #5b4a2a;
  background: repeating-linear-gradient(#3d2f19 0 3px, #8c7445 3px 5px); box-shadow: inset 0 2px 6px rgba(0, 0, 0, .5); }
.plate { font: 13px/1 var(--display); color: #3d2f19; letter-spacing: .12em; }
.knob { display: grid; justify-items: center; gap: 4px; padding: 0; background: none; border: 0; color: #3d2f19; font: bold 10px/1 var(--text); letter-spacing: .08em; text-transform: uppercase; cursor: url(/assets/img/cursor.png) 1 1, pointer; min-width: 64px; min-height: 64px; }
.knob i { width: 48px; height: 48px; border-radius: 50%; position: relative; transition: transform .35s cubic-bezier(.3, 1.4, .5, 1);
  background: conic-gradient(from 0deg, #2a2724 0 4deg, #57514a 4deg 26deg, #2a2724 26deg 30deg, #57514a 30deg 56deg, #2a2724 56deg 60deg, #57514a 60deg 86deg, #2a2724 86deg 90deg, #57514a 90deg 116deg, #2a2724 116deg 120deg, #57514a 120deg 146deg, #2a2724 146deg 150deg, #57514a 150deg 176deg, #2a2724 176deg 180deg, #57514a 180deg 206deg, #2a2724 206deg 210deg, #57514a 210deg 236deg, #2a2724 236deg 240deg, #57514a 240deg 266deg, #2a2724 266deg 270deg, #57514a 270deg 296deg, #2a2724 296deg 300deg, #57514a 300deg 326deg, #2a2724 326deg 330deg, #57514a 330deg 356deg, #2a2724 356deg);
  box-shadow: 0 3px 0 #1a1714, inset 0 0 0 7px #3b3631, inset 0 0 0 9px #8f866f; }
.knob i::after { content: ""; position: absolute; left: 50%; top: 9px; width: 4px; height: 13px; margin-left: -2px; border-radius: 2px; background: var(--sunflower); }
.knob[aria-pressed="true"] i { transform: rotate(140deg); }
.knob[aria-pressed="true"] { color: #000; }
.knob:hover i { filter: brightness(1.2); }
.tv::before, .tv::after { /* splayed legs with brass feet */
  content: ""; position: absolute; z-index: -1; bottom: -40px; width: 16px; height: 52px; clip-path: polygon(0 0, 100% 0, 75% 100%, 25% 100%);
  background: linear-gradient(#4a250d 0 80%, #d8b45a 80%); }
.tv::before { left: 9%; transform: rotate(14deg); transform-origin: top; }
.tv::after { right: 9%; transform: rotate(-14deg); transform-origin: top; }
.tv { margin-bottom: 40px; }

.panel { position: relative; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; color: var(--ink); padding: 34px 34px 36px 38px; isolation: isolate; }
.panel::before, .panel::after { content: ""; position: absolute; inset: 0; z-index: -1; clip-path: polygon(4% 0, 100% 3%, 96% 100%, 0 97%); }
.panel::before { background: var(--olive); transform: translate(9px, 9px); }
.panel::after { background: var(--lime); }
h1 { font: 27px/1.12 var(--display); margin: 0 0 14px; text-wrap: balance; }
.panel p { margin: 0 0 14px; }
.play {
  display: inline-flex; align-items: center; gap: 12px; margin: 6px 0 14px; padding: 20px 66px 20px 28px; min-height: 72px;
  color: var(--ink); font: 30px/1 var(--display); text-decoration: none; white-space: nowrap;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 80' preserveAspectRatio='none'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23c4ecff'/%3E%3Cstop offset='1' stop-color='%235fb6f0'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M2 2H232L297 40L232 78H2Z' fill='url%28%23g%29' stroke='%23000' stroke-width='3' vector-effect='non-scaling-stroke' stroke-linejoin='round'/%3E%3C/svg%3E") center / 100% 100% no-repeat;
  filter: drop-shadow(5px 5px 0 rgba(0, 0, 0, .35));
}
.play svg { width: 22px; height: 22px; flex: none; }
.play:hover { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 80' preserveAspectRatio='none'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23e3f6ff'/%3E%3Cstop offset='1' stop-color='%2386ccf7'/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath d='M2 2H232L297 40L232 78H2Z' fill='url%28%23g%29' stroke='%23000' stroke-width='3' vector-effect='non-scaling-stroke' stroke-linejoin='round'/%3E%3C/svg%3E"); }
.play:focus-visible { outline-offset: 6px; }
.small { font-size: 13px; }
.panel a:not(.play) { font-weight: bold; }
/* The music player: a 1960s jukebox console ("Select-O-Spy"). Chrome trim on an enamel cabinet, a lit window of title strips (each one a button), letter and
   number push buttons, a 45 rpm record behind glass, a brass-cloth speaker grille like the TV's. Pure CSS and SVG; it lays itself out by its own width. */
.player { container: juke / inline-size; width: min(880px, calc(100vw - 16px - var(--sal) - var(--sar))); max-width: none; max-height: calc(var(--vvh, 100dvh) - 16px - var(--sat) - var(--sab)); padding: 0; border: 0; border-radius: 18px 18px 8px 8px; overflow-y: auto; overscroll-behavior: contain; background: none; box-shadow: 0 24px 60px rgba(13, 11, 38, .6); color: var(--lilac); --chrome: linear-gradient(135deg, #f4f6f8, #a3a9b3 22%, #eef1f4 40%, #8b919c 62%, #dfe3e8 80%, #9aa0aa); }
.player::backdrop { background: rgba(23, 20, 61, .55); backdrop-filter: blur(3px); }
html:has(dialog[open]) { overflow: hidden; scrollbar-gutter: stable; }      /* the page behind a window does not scroll (wheel, touch or keys) and does not jump */
.jb { padding: 4px; border-radius: 18px 18px 8px 8px; background: var(--chrome); box-shadow: inset 0 0 0 1px #fff; }
.jb-body { padding: 8px; border-radius: 13px 13px 4px 4px; border: 2px solid #0d0b26; background: radial-gradient(ellipse 100% 60% at 50% 0, #3f38a0, transparent 70%), linear-gradient(#2c2770, #1b1650); }
.jb-top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; position: sticky; top: 0; z-index: 3; padding: 4px 0 6px; background: #2c2770; box-shadow: 0 6px 8px -4px rgba(0, 0, 0, .55); }      /* Minimise stays in reach when the window scrolls (phones, short windows) */
.jb-name { white-space: nowrap; padding: 4px 10px 3px; border-radius: 3px; background: var(--chrome); color: #1b1650; font: 13px/1.2 var(--display); letter-spacing: .08em; text-transform: uppercase; box-shadow: 0 2px 0 #0d0b26; }
.jb-free { padding: 3px 7px; border-radius: 3px; background: #6f130c; color: #ffd9c9; font: bold 10px/1.3 var(--text); letter-spacing: .12em; box-shadow: inset 0 0 0 1px #c9402f, 0 0 8px rgba(255, 90, 60, .45); }
.jb-coin { margin-left: auto; margin-right: 4px; width: 20px; height: 28px; border-radius: 10px; background: var(--chrome); box-shadow: 0 0 0 1px #0d0b26; position: relative; }
.jb-coin::after { content: ""; position: absolute; left: 50%; top: 5px; width: 3px; height: 18px; margin-left: -1.5px; border-radius: 2px; background: #050410; box-shadow: 0 1px 0 #fff; }
.jb-glass { margin-top: 7px; padding: 4px; border-radius: 9px; background: var(--chrome); box-shadow: 0 0 0 1px #0d0b26; }
.jb-lit { position: relative; padding: 6px; border-radius: 5px; background: radial-gradient(ellipse 90% 90% at 50% 0, #fff0b8, #f3b93a 70%, #c27d0a); box-shadow: inset 0 0 16px rgba(110, 50, 0, .65); }
.jb-lit::after { /* the glass: a sheen across the corner */
  content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: linear-gradient(115deg, rgba(255, 255, 255, .28) 0 14%, transparent 14% 100%); }
.jb-side { margin: 0 2px; font: bold 10px/1.2 var(--text); letter-spacing: .14em; text-transform: uppercase; color: #5a3200; }
.playlist { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px 6px; margin: 5px 0 0; padding: 0; list-style: none; }
.playlist li { display: grid; }
.strip { --band: var(--cobalt); display: grid; grid-template-columns: 27px minmax(0, 1fr); align-items: stretch; width: 100%; min-height: 42px; padding: 0; text-align: left; background: linear-gradient(#fffaea, #f2e8c6); color: #1a1325;
  border: 1px solid #6b4a10; cursor: url(/assets/img/cursor.png) 1 1, pointer; overflow: hidden; }
.strip:hover { background: #fffdf3; }
.strip .code { display: grid; place-items: center; background: var(--band); color: #0b0920; font: bold 11px/1 var(--typed); border-right: 1px solid #6b4a10; }
.strip .txt { display: flex; flex-direction: column; justify-content: center; gap: 2px; min-width: 0; padding: 3px 5px; }
.strip .song { font: bold 11px/1.15 var(--text); overflow-wrap: anywhere; }
.strip .alt { font: 10px/1.15 var(--text); color: #4a3a22; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.strip[aria-current="true"] { background: #fff; box-shadow: 0 0 0 2px var(--orange), 0 0 12px 3px rgba(255, 255, 255, .95); position: relative; z-index: 1; }
.strip[data-set="orch"] { --band: var(--lilac); } .strip[data-set="badguy"] { --band: var(--orange); } .strip[data-set="ambush"] { --band: var(--lime); }
.strip[data-set="badedum"] { --band: var(--splash-yellow); } .strip[data-set="goty"] { --band: var(--cyan); } .strip[data-set="lounge"] { --band: #ee7ba5; } .strip[data-set="ps2"] { --band: var(--cobalt); }
.jb-mid { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 8px; margin-top: 7px; }
.jb-deck { align-self: start; padding: 4px; border-radius: 7px; background: var(--chrome); box-shadow: 0 0 0 1px #0d0b26; }
.jb-win { position: relative; aspect-ratio: 1; overflow: hidden; border-radius: 4px; background: radial-gradient(circle at 50% 35%, #3e3858, #0b091c); box-shadow: inset 0 0 10px #000; }
.jb-win::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(120deg, rgba(255, 255, 255, .2) 0 18%, transparent 18%); }
.rec { position: absolute; inset: 11% 11% 11% 11%; border-radius: 50%; background: radial-gradient(circle, transparent 0 22%, #050410 22% 100%), repeating-radial-gradient(#101018 0 2px, #25252f 2px 3px);
  box-shadow: 0 0 0 1px #000; animation: spin 1.333s linear infinite paused; }
.rec::before { /* the shine on the grooves: it is what shows the record turning */
  content: ""; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(transparent 0 25deg, rgba(255, 255, 255, .26) 45deg, transparent 65deg 180deg, rgba(255, 255, 255, .2) 225deg, transparent 245deg); }
.rec::after { content: ""; position: absolute; inset: 31%; border-radius: 50%; background: radial-gradient(circle at 50% 18%, #1b1650 0 11%, transparent 12%), radial-gradient(circle, #050410 0 9%, var(--marigold) 10%); box-shadow: 0 0 0 1px #000; }
.on .rec { animation-play-state: running; }
@keyframes spin { to { transform: rotate(360deg); } }
.arm { position: absolute; left: 88%; top: 6%; width: 4px; height: 50%; margin-left: -2px; border-radius: 2px; background: var(--chrome); transform-origin: 50% 3px; transform: rotate(-14deg); transition: transform .8s ease; }
.arm::before { content: ""; position: absolute; left: -4px; top: -3px; width: 12px; height: 12px; border-radius: 50%; background: var(--chrome); box-shadow: 0 0 0 1px #000; }
.arm::after { content: ""; position: absolute; left: -2px; bottom: -4px; width: 8px; height: 7px; border-radius: 1px; background: #8b919c; }
.on .arm { transform: rotate(30deg); }
.jb-np { display: flex; flex-direction: column; justify-content: space-between; gap: 6px; min-width: 0; }
.lcd { display: flex; gap: 8px; align-items: flex-start; min-height: 42px; padding: 7px 8px; background: #050410; border: 2px solid; border-color: #0d0b26 #5f58c4 #5f58c4 #0d0b26; font: bold 12px/1.25 var(--typed); color: var(--cyan); }
.lcd .name { min-width: 0; overflow-wrap: anywhere; }
.jb-lamp .time { margin-left: auto; color: var(--sunflower); font: bold 12px/1 var(--typed); font-variant-numeric: tabular-nums; letter-spacing: 0; }
.lcd .eq { display: flex; flex: none; gap: 2px; align-items: flex-end; height: 15px; }
.lcd .eq b { width: 3px; height: 30%; background: var(--lime); }
.on .lcd .eq b { animation: eq .5s ease-in-out infinite alternate; }
.lcd .eq b:nth-child(2) { animation-delay: -.2s; } .lcd .eq b:nth-child(3) { animation-delay: -.35s; } .lcd .eq b:nth-child(4) { animation-delay: -.1s; }
@keyframes eq { to { height: 100%; } }
.jb-lamp { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 7px; min-height: 26px; margin: 0; font: bold 10px/1.2 var(--text); letter-spacing: .12em; text-transform: uppercase; color: #aaa4e6; }
.jb-lamp i { flex: none; width: 12px; height: 12px; border-radius: 50%; background: #3a1d04; box-shadow: inset 0 0 0 1px #000; }
.jb-lamp.lit { color: var(--sunflower); }
.jb-lamp.lit i { background: radial-gradient(circle at 40% 35%, #fff3c4, var(--orange) 70%); box-shadow: 0 0 9px 2px rgba(239, 163, 7, .8), inset 0 0 0 1px #000; }
.jb-keys { display: grid; gap: 4px; margin-top: 8px; }
.jb-keys div { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(44px, 1fr); gap: 4px; }
.jb-keys button { min-height: 44px; padding: 0; border-radius: 6px; background: linear-gradient(#fffdf2, #e3d8b0); color: #1a1325; font: bold 17px/1 var(--typed);
  border: 2px solid #b5bac3; box-shadow: 0 0 0 1px #0d0b26, 0 3px 0 #0d0b26; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
.jb-keys button:active { transform: translateY(2px); box-shadow: 0 0 0 1px #0d0b26, 0 1px 0 #0d0b26; }
.jb-keys .letters { grid-auto-flow: row; grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); }
.jb-keys .letters button { color: #9c1c14; }
.jb-keys .letters button.page { box-shadow: 0 0 0 1px #0d0b26, 0 3px 0 #0d0b26, inset 0 -5px 0 var(--orange); }
.jb-keys button[aria-pressed="true"] { background: radial-gradient(circle at 50% 30%, #fff8d6, #ffd45e); box-shadow: 0 0 0 1px #0d0b26, 0 0 12px 3px rgba(255, 212, 94, .85); }
.jb-ctl { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
.jb-ctl button { flex: none; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border-radius: 50%; background: var(--chrome); color: #1b1650; border: 2px solid #0d0b26; box-shadow: inset 0 0 0 2px #fff, 0 3px 0 #0d0b26; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
.jb-ctl button:active { transform: translateY(2px); box-shadow: inset 0 0 0 2px #fff, 0 1px 0 #0d0b26; }
.jb-ctl svg { width: 16px; height: 16px; fill: currentColor; }
.jb-ctl .echo { font: bold 10px/1 var(--text); letter-spacing: .04em; text-transform: uppercase; }
.jb-ctl .echo[aria-pressed="true"] { background: radial-gradient(circle at 50% 30%, #fff8d6, #ffd45e); }
.jb-ctl .echo[hidden] { display: none; }
.i-pause, .on .i-play { display: none; } .on .i-pause { display: block; }
.jb-vol { flex: 1 1 110px; display: flex; align-items: center; gap: 6px; min-width: 0; margin-left: 4px; color: var(--sunflower); }
.jb-vol svg { flex: none; width: 18px; height: 18px; fill: currentColor; }
.jb-vol input { flex: 1; min-width: 0; height: 44px; margin: 0; background: transparent; accent-color: var(--sunflower); cursor: url(/assets/img/cursor.png) 1 1, pointer; }
.jb-grille { height: 18px; margin-top: 7px; border-radius: 5px; border: 2px solid #5b4a2a; background: repeating-linear-gradient(90deg, #2a2438 0 3px, #b69b5c 3px 5px); box-shadow: inset 0 2px 6px rgba(0, 0, 0, .55), 0 1px 0 #8b919c; }
.player .credit { margin: 6px 2px 0; font-size: 11px; line-height: 1.4; color: var(--lilac); }
.player :focus-visible, .site .mini :focus-visible { outline: 3px solid #17143d; outline-offset: 2px; box-shadow: 0 0 0 6px #fff; z-index: 2; position: relative; }
@container juke (min-width: 360px) { .jb-mid { grid-template-columns: 112px minmax(0, 1fr); } .lcd { font-size: 13px; } .strip .song { font-size: 12px; } .strip .alt { font-size: 10.5px; } .strip { grid-template-columns: 30px minmax(0, 1fr); } }
@container juke (min-width: 620px) {
  .jb-body { display: grid; grid-template-columns: minmax(0, 1fr) 310px; grid-template-areas: "top top" "glass mid" "glass keys" "glass ctl" "grille grille" "credit credit"; column-gap: 12px; padding: 12px; }
  .jb-top { grid-area: top; } .jb-glass { grid-area: glass; margin-top: 8px; display: flex; } .jb-lit { flex: 1; display: flex; flex-direction: column; } .jb-mid { grid-area: mid; margin-top: 8px; }
  .jb-keys { grid-area: keys; } .jb-ctl { grid-area: ctl; } .jb-grille { grid-area: grille; height: 22px; margin-top: 10px; } .player .credit { grid-area: credit; }
  #playlist { flex: 1; display: flex; flex-direction: column; } .playlist { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 1fr; flex: 1; gap: 8px; margin-top: 8px; } .lcd { flex: 1; align-items: center; } .strip { grid-template-columns: 34px minmax(0, 1fr); } .strip .txt { padding: 6px 8px; }
  .strip .song { font-size: 14px; } .strip .alt { font-size: 12px; } .strip .code { font-size: 13px; } .jb-side { font-size: 11px; } .jb-name { font-size: 17px; }
}
@container juke (max-width: 305px) { .jb-keys div { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); } .jb-ctl { justify-content: space-between; } }
@container juke (max-width: 280px) { .playlist { grid-template-columns: minmax(0, 1fr); } .strip { min-height: 40px; } .jb-mid { grid-template-columns: 64px minmax(0, 1fr); } .jb-name { font-size: 11px; letter-spacing: .04em; padding: 4px 7px 3px; } .jb-free { font-size: 9px; letter-spacing: .06em; } .jb-vol { flex-basis: 100%; margin: 0; } .jb-ctl { justify-content: space-between; } }
/* The small player on the page: the deck of the day with an LCD, a few buttons and the way to the jukebox above. Both views show the one audio element's state. */
.mini { width: 100%; max-width: 380px; margin-top: 8px; padding: 8px; background: #2c2770; border: 2px solid; border-color: #5f58c4 #0d0b26 #0d0b26 #5f58c4; outline: 1px solid var(--ink); color: var(--sunflower); }
.mini .lcd { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; min-height: 0; padding: 7px 10px; font-size: 13px; line-height: 1.2; }
.mini .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; overflow-wrap: normal; }
.mini .time { color: var(--sunflower); font-variant-numeric: tabular-nums; }
.deck { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.deck .bevel { padding: 0 10px; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
.deck .bevel svg { width: 16px; height: 16px; fill: currentColor; }
.deck .list { flex: 1 1 auto; gap: 8px; }
.rc { padding: 2px 6px; border-radius: 9px; background: #2c2770; color: var(--sunflower); font-size: 11px; }
.jb-min { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 5px; background: var(--chrome); color: #1b1650; border: 2px solid #0d0b26; box-shadow: inset 0 0 0 1px #fff, 0 2px 0 #0d0b26; font: bold 12px/1 var(--text); letter-spacing: .06em; text-transform: uppercase; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
.jb-min svg { width: 12px; height: 12px; fill: currentColor; }
/* Email updates: one field and a button, in the hero, the What's new section and the footer (assets/updates.js posts it) */
.upd { max-width: 520px; margin: 18px 0 0; }
.upd label:not(.hp) { display: block; margin: 0 0 6px; font: bold 13px/1.3 var(--text); color: var(--sunflower); }
.upd .row { display: flex; gap: 8px; }
.upd input[type="email"] { flex: 1 1 auto; min-width: 0; min-height: 44px; padding: 0 12px; font: 16px/1.4 var(--text); color: #1b1838; background: #fff; border: 2px solid; border-color: #0d0b26 #8a83e0 #8a83e0 #0d0b26; }
.upd .bevel { flex: none; background: var(--sunflower); color: var(--ink); border-color: #fff3c9 #8a5f00 #8a5f00 #fff3c9; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
.upd .fine, .upd .msg { margin: 6px 0 0; font-size: 13px; line-height: 1.45; color: var(--lilac); }
.upd .msg { min-height: 2.9em; color: var(--sunflower); font-weight: bold; }
/* the hero's, on the lime panel: ink on lime, and the status takes the promise's place (same height, so nothing moves) */
.upd.slim { display: grid; grid-template-columns: minmax(0, 1fr); width: 100%; max-width: 380px; margin: 14px 0 0; }
.upd.slim label:not(.hp), .upd.slim .fine, .upd.slim .msg { color: var(--ink); }
.upd.slim .fine, .upd.slim .msg { grid-area: 3 / 1; min-height: 0; }
.upd.slim:has(.msg:not(:empty)) .fine { visibility: hidden; }
/* a browser in one of the site's other languages: one tap to the game in it, and its page */
.native { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; margin: -4px 0 14px; font-weight: bold; }
.native[hidden] { display: none; }
.native .bevel { min-height: 46px; padding: 0 14px; font-size: 15px; }
.native a:not(.bevel) { display: inline-flex; align-items: center; min-height: 44px; }
/* Continue, for an agent who has played before; the parts already reached carry a tick */
.again { margin: -4px 0 12px; font-weight: bold; }
.hero-btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
.hero-btns .bevel { min-height: 46px; padding: 0 12px; font-size: 14px; }
.parts a.done { grid-auto-flow: column; gap: 2px; background: var(--lime); }
.parts a.done::after { content: "\2713"; font-size: 11px; }
.linkish { padding: 0; background: none; border: 0; color: inherit; font: inherit; font-weight: bold; text-decoration: underline; cursor: url(/assets/img/cursor.png) 1 1, pointer; }

/* The account and report windows: a plain modern card in the site's colours (a sign-in form should look like one people trust) */
.acct-open { cursor: url(/assets/img/cursor.png) 1 1, pointer; }
dialog.win { width: min(420px, calc(100vw - 32px - var(--sal) - var(--sar))); max-height: calc(var(--vvh, 100dvh) - 24px - var(--sat) - var(--sab)); padding: 0; color: #1b1838; background: #fff; border: 0; border-radius: 16px; box-shadow: 0 24px 60px rgba(13, 11, 38, .45); overflow: hidden; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
dialog.win[open] { display: flex; flex-direction: column; }
.win .bar { flex: none; }
.win > .body { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
dialog.win::backdrop { background: rgba(23, 20, 61, .55); backdrop-filter: blur(3px); }
.win .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 20px 16px 24px; background: linear-gradient(120deg, var(--indigo-deep), #1d6db3); color: var(--white); font: 20px/1.1 var(--display); }
.win .bar button { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: rgba(255, 255, 255, .16); color: var(--white); font: 22px/1 system-ui, sans-serif; cursor: pointer; }
.win .bar button:hover { background: rgba(255, 255, 255, .28); }
.win .body { padding: 20px 24px 24px; }
.win .tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; margin-bottom: 18px; background: #eeedf7; border-radius: 10px; }
.win .tabs button { min-height: 40px; border: 0; border-radius: 8px; background: none; color: #4a4670; font: 600 14px system-ui, sans-serif; cursor: pointer; }
.win .tabs button[aria-selected="true"] { background: #fff; color: #1b1838; box-shadow: 0 1px 3px rgba(13, 11, 38, .18); }
.win label { display: block; margin: 0 0 14px; font: 600 13px/1.3 system-ui, sans-serif; color: #2a2650; }
.win label small { font-weight: 400; color: #6b6790; }
.win input, .win textarea { display: block; width: 100%; margin-top: 6px; min-height: 44px; padding: 10px 12px; font: 15px/1.4 system-ui, sans-serif; color: #1b1838; background: #fff; border: 1px solid #c9c6e0; border-radius: 10px; }
.win textarea { resize: vertical; }
.win label.tick { display: flex; align-items: center; gap: 10px; font-weight: 400; }
.win label.tick input { flex: none; width: 20px; min-height: 20px; margin: 0; padding: 0; }
@media (pointer: coarse) { .win label.tick input { width: 44px; height: 44px; } }      /* a touch target of 44 px, now that the box is always there */
.win input:focus, .win textarea:focus { outline: none; border-color: var(--cobalt); box-shadow: 0 0 0 3px rgba(51, 142, 216, .25); }
.win .go { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 18px; }
.win .go .bevel { flex: 1; min-height: 46px; padding: 0 18px; border: 0; outline: 0; border-radius: 10px; background: #1d6db3; color: var(--white); font: 600 15px system-ui, sans-serif; cursor: pointer; }
.win .go .bevel:hover { background: #185e9c; }
.win .go .bevel.quiet { background: #eeedf7; color: #2a2650; }
.win .go .danger { background: #c4314b; }
.win .go .danger:hover { background: #a92840; }
/* Difficulty, asked before a mission or part starts (the links into a level); the game's own four levels and words (CRES.dll 3, 460-463, 614-618) */
#diff { width: min(560px, calc(100vw - 32px - var(--sal) - var(--sar))); }
#diff .which { margin: 0 0 14px; font: 18px/1.2 var(--display); color: var(--indigo-deep); }
#diff ol { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
#diff ol button { display: grid; gap: 3px; width: 100%; min-height: 64px; padding: 10px 14px; text-align: left; cursor: url(/assets/img/cursor.png) 1 1, pointer;
  background: var(--sunflower); color: var(--ink); border: 2px solid; border-color: #fff3c9 #8a5f00 #8a5f00 #fff3c9; outline: 1px solid var(--ink); }
#diff ol button:hover { background: #ffdc85; }
#diff ol button:active { border-color: #8a5f00 #fff3c9 #fff3c9 #8a5f00; }
#diff ol button:focus-visible { outline: 3px solid var(--indigo-deep); outline-offset: 2px; }
#diff ol b { font: 20px/1.1 var(--display); letter-spacing: .02em; }
#diff ol span { font: 13px/1.35 var(--text); }
#diff ol .last { background: #8fd3fb; border-color: #e1f4ff #2a6f9c #2a6f9c #e1f4ff; }
#diff ol .last:hover { background: #b5e3fd; }
#diff ol .last b::after { content: "Last time"; margin-left: 10px; padding: 2px 6px; vertical-align: middle; font: bold 10px/1 var(--text); letter-spacing: .06em; text-transform: uppercase; color: var(--sunflower); background: var(--ink); }
#diff .fine { margin: 14px 0 0; font-size: 13px; color: #4a4670; }
.win .msg:empty { display: none; }
.win .link { display: block; margin: 14px auto 0; padding: 6px; border: 0; background: none; color: #1d6db3; font: 600 14px system-ui, sans-serif; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.win .msg { min-height: 1.4em; margin: 10px 0 0; color: #b0263d; font-size: 14px; font-weight: 600; }
.win .fine { margin: 4px 0 0; font-size: 13px; line-height: 1.5; color: #5d5982; }
.win .sent { margin: 0 0 14px; padding: 10px 12px; border-radius: 10px; background: #eaf5d6; color: #2f4a0b; font-weight: 600; }
.win hr { border: 0; border-top: 1px solid #e6e4f2; margin: 20px 0; }
.win details summary { min-height: 0; font: 600 14px system-ui, sans-serif; color: #5d5982; }
.win :focus-visible { outline: 3px solid var(--cobalt); outline-offset: 2px; }

/* Section heads: the menu's cyan-to-yellow title stripe */
section { padding: 8px 24px 36px; }
h2 { /* the menu's title stripe (see the in-game menus): a cyan glow running into yellow, fading out at both ends */
  font: 30px/1 var(--display); color: var(--ink); margin: 8px -24px 22px; padding: 12px 24px 10px;
  background: linear-gradient(90deg, var(--cyan) 0, #a6f7ff 32%, #fff27a 68%, var(--sunflower) 100%);
}
/* Missions: the tab of a UNITY dossier folder (INTERFACE/SKINS/DOSSIER.dtx) */
#missions h2::after { content: "EYES ONLY"; margin-left: 18px; padding: 1px 6px; border: 2px solid #8f0f17; color: #8f0f17; font: bold 12px/1 var(--typed); vertical-align: 6px; display: inline-block; transform: rotate(-4deg); }
/* Screenshots: a strip of 35 mm film */
#screens h2 { margin: 0 -24px 22px; padding: 22px 24px 20px; color: var(--sunflower); background:
  radial-gradient(circle, #0e0c24 0 4px, transparent 4.5px) 0 4px / 22px 22px repeat-x,
  radial-gradient(circle, #0e0c24 0 4px, transparent 4.5px) 0 calc(100% - 4px) / 22px 22px repeat-x, #000; }
.lede { max-width: 72ch; text-wrap: pretty; margin: 0 0 22px; color: var(--lilac); }

#screens { background: #0e0c24; border-top: 2px solid var(--ink); }
#screens h2 { margin-top: 0; }
/* Screenshots: thumbnails in sunken frames, each a link to the full-size picture, as galleries were */
.lead { margin: 0 0 22px; }
.lead img, .shots img { width: 100%; border: 3px solid; border-color: #0d0b26 #8a83e0 #8a83e0 #0d0b26; outline: 1px solid var(--ink); background: var(--ink); }
.lead figcaption, .shots span { display: block; margin-top: 8px; font: bold 13px/1.4 var(--text); color: var(--sunflower); }
.shots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 22px; margin: 0; padding: 0; list-style: none; }
.lead a:hover img, .shots a:hover img { border-color: var(--sunflower) var(--marigold) var(--marigold) var(--sunflower); }
/* The screenshot viewer: one picture at a time, full window, with the caption and the way to the next */
dialog.viewer { width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: #0d0b26; color: var(--white); overflow: hidden; }
dialog.viewer::backdrop { background: rgba(13, 11, 38, .9); }
.viewer .stage { position: absolute; inset: calc(64px + var(--sat)) calc(88px + var(--sar)) calc(84px + var(--sab)) calc(88px + var(--sal)); display: grid; place-items: center; touch-action: pan-y pinch-zoom; }
.viewer .stage img { transition: opacity .15s; max-width: 100%; max-height: 100%; width: auto; height: auto; border: 3px solid var(--marigold); outline: 1px solid var(--ink); background: var(--ink); box-shadow: 0 20px 60px rgba(0, 0, 0, .6); }
.viewer .top { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: calc(12px + var(--sat)) calc(16px + var(--sar)) 0 calc(24px + var(--sal)); }
.viewer .count { margin: 0; padding: 0; background: none; font: bold 14px/1 var(--typed); color: var(--lilac); }
.viewer .cap { position: absolute; left: 0; right: 0; bottom: 0; min-height: calc(84px + var(--sab)); display: grid; place-items: center; padding: 8px calc(24px + var(--sar)) calc(20px + var(--sab)) calc(24px + var(--sal)); text-align: center; font: bold 16px/1.4 var(--text); color: var(--sunflower); }
.viewer button { display: grid; place-items: center; padding: 0; border: 3px solid var(--ink); border-radius: 50%; background: var(--marigold); color: var(--ink); cursor: pointer; box-shadow: 0 4px 0 var(--ink); }
.viewer button:hover { background: var(--sunflower); }
.viewer button:focus-visible { outline: 3px solid var(--white); outline-offset: 3px; }
.viewer .x { width: 44px; height: 44px; font: 26px/1 system-ui, sans-serif; }
.viewer .nav { position: absolute; top: 50%; width: 56px; height: 56px; margin-top: -28px; font: bold 26px/1 system-ui, sans-serif; }
.viewer .prev { left: calc(16px + var(--sal)); } .viewer .next { right: calc(16px + var(--sar)); }
@media (max-width: 700px) {
  .viewer .stage { inset: calc(60px + var(--sat)) calc(12px + var(--sar)) calc(128px + var(--sab)) calc(12px + var(--sal)); }
  .viewer .nav { top: auto; bottom: calc(76px + var(--sab)); margin: 0; width: 48px; height: 48px; }
  .viewer .cap { min-height: calc(72px + var(--sab)); padding-bottom: calc(14px + var(--sab)); font-size: 14px; }
}
@media (max-height: 500px) {
  .viewer .stage { inset: calc(52px + var(--sat)) calc(76px + var(--sar)) calc(44px + var(--sab)) calc(76px + var(--sal)); }
  .viewer .cap { min-height: calc(44px + var(--sab)); padding: 4px calc(24px + var(--sar)) calc(10px + var(--sab)) calc(24px + var(--sal)); font-size: 13px; }
  .viewer .nav { top: 50%; bottom: auto; margin-top: -24px; }
}
@media (prefers-reduced-motion: reduce) { .viewer .stage img { transition: none; } }

/* Missions: the game's own polaroids */
.missions { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 34px 24px; margin: 0; padding: 0; list-style: none; }
.mission { position: relative; display: grid; grid-row: span 5; grid-template-rows: subgrid; align-content: start; row-gap: 0; scroll-margin-top: 24px; }

/* The polaroid turns over on hover or keyboard focus: the game's own mission briefing is typed on the back. Only the picture and the note turn;
   the link box stays put, so a click anywhere on it still starts the mission. */
.pic { position: relative; width: 100%; max-width: 240px; perspective: 900px; transform: rotate(-2.6deg); transition: transform .15s; }
.mission:nth-child(3n+2) .pic { transform: rotate(2deg); }
.mission:nth-child(3n) .pic { transform: rotate(-1.2deg); }
.mission:hover .pic, .mission:focus-within .pic { transform: rotate(0); }
.mission .photo { display: block; }
.pic { grid-row: 1; } .mission h3 { grid-row: 2; } .where { grid-row: 3; } .mission .parts { grid-row: 4; } .interlude { grid-row: 5; }
.photo img, .brief { backface-visibility: hidden; transition: transform .45s cubic-bezier(.3, .7, .3, 1); box-shadow: 5px 5px 0 rgba(0, 0, 0, .45); }
.photo img { width: 100%; }
.brief { position: absolute; inset: 0; margin: 0; padding: 10px 12px; overflow: hidden; pointer-events: none; transform: rotateY(180deg);
  background: #f3ead2; color: var(--ink); font: 13px/1.28 var(--typed); border: 1px solid #c9bd99; }
.brief b { display: block; margin-top: 6px; font-family: var(--text); font-size: 11px; }
.mission:hover .photo img, .mission:focus-within .photo img { transform: rotateY(-180deg); }
.mission:hover .brief, .mission:focus-within .brief { transform: rotateY(0); }
.mission.back:not(:hover) .photo img { transform: none; }
.mission.back:not(:hover) .brief { transform: rotateY(180deg); }
h3 { font: bold 18px/1.25 var(--text); margin: 16px 0 2px; }
.where { margin: 0 0 10px; color: var(--lilac); font-size: 14px; }
h3 small { display: block; margin-bottom: 2px; font: bold 12px/1.4 var(--text); color: var(--sunflower); }
.new { display: inline-block; margin-left: 6px; padding: 0 5px; background: #c2410c; color: var(--white); font: bold 11px/16px var(--text); transform: rotate(-4deg); }
/* The PS2-only chapter (owner, 2026-10-12: highlighted, with the PS2 logo): first in the list, a framed card with a hard drop shadow like the polaroids, the logo stuck on its polaroid */
.mission.ps2 { margin: -12px; padding: 12px 12px 14px; background: var(--indigo); border: 2px solid var(--sunflower); box-shadow: 5px 5px 0 rgba(0, 0, 0, .45); }
.ps2-label { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
.ps2-logo { width: auto; height: 21px; padding: 2px 6px; background: var(--white); border-radius: 4px; flex: none; }
.parts { display: flex; flex-wrap: wrap; gap: 5px; margin: 0; align-self: start; }
.parts a {
  display: inline-grid; place-items: center; min-width: 44px; height: 44px; background: var(--sunflower); color: var(--ink); font: bold 15px/1 var(--text); text-decoration: none;
  border: 2px solid; border-color: #fff3c9 #8a5f00 #8a5f00 #fff3c9; outline: 1px solid var(--ink);
}
.parts a:hover { background: #ffdc85; }
.parts a:active { border-color: #8a5f00 #fff3c9 #fff3c9 #8a5f00; }
.interlude { margin: 12px 0 0; font-size: 14px; color: var(--lilac); align-self: start; }
.interlude a { font-weight: bold; color: var(--white); }
.mission.back .pic { outline: 4px solid var(--splash-yellow); outline-offset: 4px; }
.here { position: absolute; z-index: 2; left: -6px; top: -30px; padding: 4px 10px; background: var(--splash-yellow); color: var(--ink); font: bold 13px/1.3 var(--text); border: 2px solid var(--ink); transform: rotate(-3deg); }


/* The game */
#game { background: var(--cobalt) radial-gradient(circle at 81% 230px, #ffd45e 0 110px, var(--amber) 110px 175px, var(--marigold) 175px 240px, transparent 240px); border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); }
#game h2 { margin-top: 0; }
.news { margin: 0 0 18px; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px 28px; }
.news time { font: bold 12px/1 var(--typed); color: var(--sunflower); letter-spacing: .04em; text-transform: uppercase; }
.news h3 { font: bold 15px/1.3 var(--text); margin: 4px 0 2px; }
.news p { margin: 0; color: var(--lilac); }
#new > p { margin: 0; }
.making { display: flex; align-items: center; gap: 12px 28px; flex-wrap: wrap; }
.making p { flex: 1 1 420px; max-width: 70ch; margin: 0; }
.making p:last-child { flex: 0 0 auto; }
.game { display: grid; grid-template-columns: minmax(0, 700px) minmax(0, 1fr); gap: 20px 36px; align-items: center; justify-items: center; }
.game > div:first-child { position: relative; isolation: isolate; color: var(--ink); padding: 28px 32px 26px 34px; }
.game > div:first-child::before, .game > div:first-child::after { content: ""; position: absolute; inset: 0; z-index: -1; clip-path: polygon(2% 0, 100% 2%, 98% 100%, 0 98%); }
.game > div:first-child::before { background: var(--olive); transform: translate(9px, 9px); }
.game > div:first-child::after { background: var(--lime); }
.awardrow { grid-column: 1 / -1; justify-self: stretch; margin-top: 8px; }
.awardrow > p { color: var(--ink); font-weight: bold; }
.game p { max-width: 62ch; }
.henchmen { width: 340px; margin: -20px auto 0; filter: drop-shadow(6px 6px 0 rgba(0, 0, 0, .35)); }
.side { display: grid; gap: 0; align-content: start; }

.awards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; gap: 14px; margin: 4px 0 0; padding: 0; list-style: none; }
.awards li { padding: 18px 16px 16px; background: #f3ead2; color: #3b3326; font: 13px/1.4 var(--typed); text-align: center; border: 3px double #8a6d2b; outline: 1px solid var(--ink); box-shadow: 4px 4px 0 rgba(0, 0, 0, .4); }
.awards b { display: block; margin-bottom: 8px; color: var(--ink); font: 18px/1.15 var(--display); }

/* Gadgets: inventory slots */
.gadgets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 28px 24px; margin: 0; padding: 0; list-style: none; }
.gadgets li { display: grid; grid-template-rows: auto auto 1fr; gap: 10px; }
.slot { width: 152px; height: 152px; padding: 2px; background: #2e2a1f; border: 2px solid; border-color: #0d0b26 #8a83e0 #8a83e0 #0d0b26; }
.slot img { display: block; width: 144px; height: 144px; }
.gadgets b { display: block; font-size: 16px; }
.gadgets q { display: block; font: 14px/1.45 var(--typed); color: var(--lilac); }

/* Controls: the reference card from the box */
.card { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 0 28px; margin: 0; padding: 18px 22px; background: #f4ecd6; color: var(--ink); border: 2px solid var(--ink); box-shadow: 6px 6px 0 rgba(0, 0, 0, .4); }
.card div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; padding: 7px 0; border-bottom: 1px dotted #9a8f72; }
.card dt { font-weight: bold; }
.card dd { margin: 0 0 0 auto; text-align: right; }
.card dt { white-space: nowrap; }
kbd { display: inline-block; min-width: 1.6em; padding: 0 5px; font: bold 12px/20px var(--text); text-align: center; background: var(--white); border: 1px solid #555; border-bottom-width: 3px; border-radius: 3px; }
footer kbd { color: var(--ink); }
details { margin-top: 22px; max-width: 62ch; }
summary { display: inline-flex; align-items: center; min-height: 44px; font-weight: bold; cursor: url(/assets/img/cursor.png) 1 1, pointer; }
summary::marker { color: var(--sunflower); }
.stamp { display: inline-block; margin-left: 10px; padding: 0 6px; border: 2px solid #ff5a4f; color: #ff7a70; font: bold 12px/18px var(--typed); transform: rotate(-3deg); }
details ul { margin: 6px 0 0; padding-left: 20px; }
details code { font: bold 14px var(--typed); color: var(--sunflower); }

/* Footer: 88x31 buttons and the small print */
footer { padding: 22px 24px 28px; border-top: 2px solid var(--ink); background: var(--night); font-size: 12px; color: var(--lilac); }
.badges { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 18px; padding: 0; list-style: none; }
.badges li { display: grid; place-items: center; width: 88px; height: 31px; font: bold 9px/1.05 var(--text); text-align: center; letter-spacing: .02em; border: 1px solid var(--ink); outline: 1px solid #8a83e0; }
.b1 { background: linear-gradient(var(--cyan), var(--cobalt)); color: var(--ink); }
.b2 { background: var(--ink); color: var(--splash-yellow); }
.b3 { background: linear-gradient(90deg, var(--marigold), var(--sunflower)); color: var(--ink); }
.b4 { background: var(--lime); color: var(--ink); }
footer p { margin: 0 0 8px; max-width: 90ch; }
footer .end { display: flex; flex-wrap: wrap; gap: 8px 22px; }
footer .langs { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 0 0 8px; }      /* the language switcher (tools/lang-pages.py) */
footer .langs a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }

@media (min-width: 1180px) and (min-resolution: 2dppx) { .screen img { image-rendering: pixelated; } }
@media (max-width: 1000px) {
  .shots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hero { padding: 28px 24px 34px; }
  .hero { grid-template-columns: minmax(0, 1fr); justify-items: center; }
  .panel { max-width: 640px; }
  .game { grid-template-columns: 1fr; }
  .gadgets { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .henchmen { width: 260px; }
}
@media (max-width: 700px) {
  .site { margin: 0; border-width: 0; outline: 0; box-shadow: none; }
  .hero { padding: 16px 16px 26px; gap: 22px; }
  .tv { width: 100%; }
  .panel { order: -1; }
  .cabinet { grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 12px; border-radius: 16px; }
  .bezel { padding: 8px; border-radius: 18px; }
  .screen { width: 100%; }
  .side { grid-template-rows: none; grid-template-columns: auto auto minmax(0, 1fr); align-items: center; padding: 6px 10px; gap: 10px; }
  .grille { min-height: 44px; align-self: stretch; }
  .plate { display: none; }
  .play { font-size: 21px; padding: 16px 56px 16px 20px; min-height: 58px; }
  .panel { padding: 24px 22px 26px 24px; }
  section { padding: 8px 16px 30px; }
  h2 { margin: 8px -16px 20px; padding: 12px 16px 10px; font-size: 26px; }
  #screens h2 { margin: 0 -16px 20px; padding: 20px 16px 18px; }
  .top { gap: 8px; }
  .wordmark { font-size: 19px; }
  body { font-size: 16px; }
  .small, .where, .interlude, footer, .upd .fine, .upd .msg, .tip, .gadgets q, .win .fine, #diff .fine, #diff ol span { font-size: 16px; }
  .top { padding: 10px 16px; }
  footer { padding: 20px 16px 26px; }
}
@media (max-width: 560px) {
  .awards { grid-template-columns: 1fr; }
  .game > div:first-child { padding: 22px 20px; }
  .missions { grid-template-columns: 1fr; gap: 26px; }
  .mission { display: grid; grid-template-columns: 124px minmax(0, 1fr); gap: 0 16px; align-items: start; }
  .mission { grid-row: auto; grid-template-rows: none; }
  .pic { grid-row: span 4; width: 124px; }
  .mission:hover .photo img, .mission:focus-within .photo img { transform: none; }
  .mission h3 { margin-top: 0; }
  .gadgets { grid-template-columns: 1fr 1fr; gap: 24px 16px; }
  .slot { width: 104px; height: 104px; }
  .slot img { width: 96px; height: 96px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .ticker { white-space: normal; line-height: 1.5; padding: 8px 16px; }
  .ticker div { display: block; }
  .ticker p { padding: 0; }
  .ticker p + p { display: none; }
}
/* Touch screens cannot hover: the briefing is printed under each mission instead of on the back of the photo. */
@media (hover: none) {
  .pic { display: contents; }
  .brief { position: static; grid-column: 1 / -1; order: 9; margin: 12px 0 0; padding: 0; transform: none; backface-visibility: visible; background: none; border: 0; box-shadow: none; color: var(--lilac); font: 16px/1.5 var(--text); }
  .brief b { display: none; }
  .mission { grid-template-rows: none; grid-row: auto; }
  .mission .photo { width: 100%; max-width: 240px; }
  .mission:hover .photo img, .mission:focus-within .photo img { transform: none; }
}
@media (hover: none) and (max-width: 560px) { .mission .photo { grid-area: 1 / 1 / span 4; width: 124px; } .mission h3, .where, .mission .parts, .interlude { grid-row: auto; grid-column: 2; } }
@media (hover: none) and (max-width: 380px) { .mission { grid-template-columns: 100px minmax(0, 1fr); gap: 0 12px; } .mission .photo { width: 100px; } }
/* The way in from a phone, a tablet or a controller: a menu button for the narrow masthead, the three control cards (the one this device uses first), taps that fit a thumb */

.tch, .tt { display: none; }
@media (hover: none) { .desk { display: none; } .tch { display: inline; }
  .interlude { display: flex; flex-wrap: wrap; gap: 8px; }
  .interlude .lbl { flex-basis: 100%; } .interlude .c { display: none; }
  .interlude a { display: inline-flex; align-items: center; min-width: 44px; min-height: 44px; padding: 0 12px; background: var(--lilac); color: var(--ink); font: bold 15px/1 var(--text); text-decoration: none; border: 2px solid; border-color: #fff #7d77c9 #7d77c9 #fff; outline: 1px solid var(--ink); }
}
a, button, summary { touch-action: manipulation; }
@media (max-width: 700px), (max-width: 860px) and (pointer: coarse) {
  .js .top .menu { display: inline-flex; }
  .js .top:not(.open) nav { display: none; }
  .wordmark { display: inline-flex; flex: 1; align-items: center; min-width: 0; min-height: 44px; line-height: 1.05; }
  .wordmark img { flex: none; vertical-align: baseline; }
  .top nav { width: 100%; }
  .top nav ul { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .top nav .bevel { width: 100%; font-size: 15px; }
}
/* Annotated controls: figures on the reference card (the touch layout is the real game's, measured; the controller is drawn). Numbers tie each picture to the key under it. */
.fig { position: relative; margin: 0 0 18px; padding: 14px 18px 20px; background: #f4ecd6; color: var(--ink); border: 2px solid var(--ink); box-shadow: 6px 6px 0 rgba(0, 0, 0, .4); }
.fig::before { content: ""; position: absolute; inset: 5px; border: 1px solid #b9ad8c; pointer-events: none; }
.figno { margin: 0 0 14px; font: bold 12px/1.3 var(--typed); letter-spacing: .14em; text-transform: uppercase; color: #5b4a2a; }
.figno span { margin-left: 10px; color: var(--ink); }
.fig svg { display: block; width: 100%; height: auto; }
.fig .ov, .fig svg { font-family: var(--text); }
.scr { position: relative; aspect-ratio: 844 / 390; overflow: hidden; border-radius: 12px; background: #17143d; }
.scr img, .scr .ov { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.phone-w { display: flex; justify-content: center; }
.phone { position: relative; width: min(100%, 900px); padding: 15px 14px 15px 30px; border: 3px solid var(--ink); border-radius: 40px; background: linear-gradient(#34323d, #15141b); box-shadow: inset 0 0 0 2px #4d4b59, 5px 5px 0 rgba(0, 0, 0, .35); }
.phone::before { content: ""; position: absolute; left: 11px; top: 50%; width: 6px; height: 44px; margin-top: -22px; border-radius: 3px; background: #050408; box-shadow: 0 -34px 0 -1px #2c3d68, 0 34px 0 -1px #050408; }
.phone .scr { border-radius: 14px; box-shadow: 0 0 0 2px #050408; }
.phone-n { display: none; gap: 18px; }
.half .cap { margin: 0 0 6px; font: 16px/1.2 var(--display); }
.half .scr { aspect-ratio: 422 / 390; border: 3px solid var(--ink); border-radius: 10px; }
.half .scr img { object-fit: cover; object-position: 0 50%; }
.half + .half .scr img { object-position: 100% 50%; }
.tray { margin: 16px auto 0; max-width: 340px; }
.tray .scr { aspect-ratio: 204 / 108; border: 3px solid var(--ink); border-radius: 10px; }
.tray .tc { margin: 8px 0 0; font-size: 16px; line-height: 1.45; }
.tl { margin: 10px 0 0; padding: 0; list-style: none; font-size: 14px; line-height: 1.4; }
.tl li { padding: 5px 0; border-top: 1px dotted #9a8f72; }
.tl b:not(.n) { margin-right: 4px; }
.rg { fill: none; stroke: var(--marigold); stroke-width: 4; filter: drop-shadow(0 0 1.5px #000); }
.ov .ld { fill: none; stroke: #fff; stroke-width: 2.5; filter: drop-shadow(0 0 1.5px #000); }
.zone { fill: rgba(255, 255, 255, .05); stroke: rgba(255, 255, 255, .75); stroke-width: 2.5; stroke-dasharray: 9 8; }
.pin { fill: var(--marigold); stroke: var(--ink); stroke-width: 2.5; }
.num { fill: var(--ink); font-weight: 900; text-anchor: middle; dominant-baseline: central; }
.chip { fill: rgba(23, 20, 61, .84); stroke: #f4ecd6; stroke-width: 1.5; }
.nm { fill: #fff3c9; font: bold 15px var(--text); dominant-baseline: central; }
.n { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 4px; margin-right: 6px; border: 2px solid var(--ink); border-radius: 11px; background: var(--marigold); font: 900 12px/1 var(--text); }
.key div { display: block; }
.key dd { margin: 2px 0 0 28px; text-align: left; max-width: 34em; }
.pad-n { display: none; max-width: 560px; margin: 0 auto; }
.bd { fill: var(--cobalt); stroke: var(--ink); stroke-width: 4; stroke-linejoin: round; }
.hl { fill: none; stroke: rgba(255, 255, 255, .55); stroke-width: 5; stroke-linecap: round; }
.tg { fill: var(--amber); stroke: var(--ink); stroke-width: 3.5; }
.bm { fill: var(--sunflower); stroke: var(--ink); stroke-width: 3.5; }
.dp, .wl { fill: var(--night); stroke: var(--ink); stroke-width: 3; stroke-linejoin: round; }
.cp { fill: #4b4690; stroke: var(--ink); stroke-width: 3; }
.cr { fill: none; stroke: var(--lilac); stroke-width: 2; opacity: .7; }
.sm, .fb { fill: var(--sunflower); stroke: var(--ink); stroke-width: 3; }
.gx { fill: var(--ink); font: 900 19px var(--text); text-anchor: middle; dominant-baseline: central; }
.gs { fill: none; stroke: var(--ink); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.pad-w .ld, .pad-n .ld { fill: none; stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; }
.dot { fill: var(--ink); stroke: #fff; stroke-width: 1.5; }
.lb { fill: var(--ink); font-size: 15px; }
.lb .a { font: 800 19px var(--text); }
.lb .b { fill: #3a3320; }
@media (max-width: 1099px) { .pad-w { display: none; } .pad-n { display: block; } }
@media (max-width: 700px) { .phone-w { display: none; } .phone-n { display: grid; } .fig { padding: 12px 12px 16px; } }
@media (min-width: 1180px) { .fig-touch { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 0 26px; align-items: start; } .fig-touch .figno { grid-column: 1 / -1; } .fig-touch .tray { margin: 0; max-width: none; } }
.groups { display: flex; flex-direction: column; gap: 36px; }
.group h3 { margin: 0 0 14px; font: 24px/1.15 var(--display); color: var(--sunflower); }
.tip { max-width: 62ch; margin: 14px 0 0; color: var(--lilac); }
.group details { margin-top: 18px; }
@media (max-width: 1000px) and (pointer: coarse) { .panel { order: -1; } }
@media (pointer: coarse) {
  .wordmark { display: inline-flex; align-items: center; min-height: 44px; }
  .strip { min-height: 44px; }
  .playlist { gap: 8px; } .jb-keys div, .jb-ctl, .deck { gap: 8px; } .parts { gap: 8px; }
  .win .bar button { width: 44px; height: 44px; } .win .tabs button, .win .link { min-height: 44px; }
  .win input, .win textarea { font-size: 16px; }
  .jb-keys { gap: 8px; } .tv .side { gap: 8px; } .top nav ul { gap: 8px; }
  footer .end a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }
  .kb { display: none; } .tt { display: inline; }
}
@media (max-height: 500px) {
  .ticker { display: none; }
  .hero { padding-top: 12px; gap: 16px; } .panel { padding: 16px 22px 18px 24px; } h1 { margin-bottom: 8px; font-size: 22px; } .panel p { margin-bottom: 8px; } .play { margin: 2px 0 10px; }
  .win .bar { padding: 10px 14px 10px 20px; font-size: 18px; } .win .body { padding: 12px 20px 16px; }
  .win textarea { height: 72px; } #diff .which { margin-bottom: 8px; } #diff ol { grid-template-columns: 1fr 1fr; gap: 8px; } #diff ol button { min-height: 56px; padding: 6px 12px; } #diff ol b { font-size: 17px; } #diff ol span { font-size: 14px; }
}
/* Last, so it wins over the bevels' own outlines. */
.site :focus-visible, .skip:focus-visible { outline: 3px solid var(--cyan); outline-offset: 3px; }
/* The chat bubble: a link to /chat/, and a click opens the chat panel instead (assets/chat.js, imported on the click). A speech balloon with an "on air" lamp, bottom left inside the
   safe areas, there from the moment the page opens; hidden while a window is open; the page ends with room for it, so it never sits on the last of the page. */
.chat-bubble { position: fixed; z-index: 20; left: calc(18px + env(safe-area-inset-left, 0px)); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 9px; min-height: 48px; padding: 0 18px 0 15px;
  background: #fdcb5e; color: #000; font: 17px/1 "Bowlby One", "Arial Black", Impact, sans-serif; text-decoration: none; border: 2px solid #000; border-radius: 24px 24px 24px 4px; filter: drop-shadow(5px 5px 0 #17143d); }
.chat-bubble::before, .chat-bubble::after { content: ""; position: absolute; left: 8px; bottom: -14px; border-right: 16px solid transparent; border-top: 14px solid #000; }
.chat-bubble::after { left: 11px; bottom: -9px; border-right-width: 11px; border-top: 10px solid #fdcb5e; }
.chat-bubble:hover { background: #ffdc85; } .chat-bubble:hover::after { border-top-color: #ffdc85; }
.chat-bubble:active { transform: translate(2px, 2px); filter: drop-shadow(3px 3px 0 #17143d); }
.chat-bubble:focus-visible { outline: 3px solid #44e4ff; outline-offset: 4px; }
.chat-bubble i { width: 12px; height: 12px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #f4ffd0, #acca52 55%, #5d7420); box-shadow: 0 0 0 2px #000, 0 0 8px 2px rgba(172, 202, 82, .8); animation: on-air 1.2s ease-in-out 4 alternate; }
@keyframes on-air { to { box-shadow: 0 0 0 2px #000, 0 0 2px 0 rgba(172, 202, 82, .3); } }
@media (prefers-reduced-motion: reduce) { .chat-bubble i { animation: none; } }
@media (max-width: 560px) { .chat-bubble { min-height: 44px; padding: 0 14px 0 12px; font-size: 15px; } }
/* A phone keeps it bottom right: there the hero's buttons fill the left of the first screen (owner, 2026-10-24: bottom left, shown from the first screen). */
@media (max-width: 560px), (max-height: 520px) { .chat-bubble { left: auto; right: calc(18px + env(safe-area-inset-right, 0px)); border-radius: 24px 24px 4px 24px; }
  .chat-bubble::before, .chat-bubble::after { left: auto; right: 8px; border-right: 0; border-left: 16px solid transparent; } .chat-bubble::after { right: 11px; border-left-width: 11px; } }
html:has(dialog[open]) .chat-bubble, .chat-bubble[hidden] { display: none; }
body { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 84px); }
</style>
<!-- lang:flags-head -->
<style>
.lf { position: relative; flex: none; margin-left: auto; }
.nn-bell + .lf, .lf + .nn-bell { margin-left: 0; }
.lf-s { position: absolute; }
.lf-f { display: block; flex: none; width: 24px; height: 16px; box-shadow: 0 0 0 1px #0d0b26; }
.lf-b { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; padding: 0; background: #2c2770; border: 2px solid; border-color: #5f58c4 #0d0b26 #0d0b26 #5f58c4; outline: 1px solid #000; cursor: pointer; }
.lf-b:hover { background: #3a348a; }
.lf-l { margin: 0; padding: 0; list-style: none; }
.lf-l[popover] { display: block; position: fixed; inset: 64px 12px auto auto; width: auto; height: auto; min-width: 200px; margin: 0; padding: 4px 0; overflow: visible; background: var(--indigo-deep, #2a2566); color: #fff;
  border: 2px solid; border-color: #8a83e0 #0d0b26 #0d0b26 #8a83e0; outline: 1px solid #000; box-shadow: 8px 8px 0 rgba(0, 0, 0, .35); }
.lf-l[popover]:not(:popover-open) { display: none; }      /* (the pages' own .top ul rule would show it) */
@supports (anchor-name: --a) { .lf-b { anchor-name: --lf; } .lf-l[popover] { position-anchor: --lf; inset: calc(anchor(bottom) + 8px) anchor(right) auto auto; } }
.lf-l a { position: relative; display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 16px; color: inherit; text-decoration: none; font: 15px/1.2 Verdana, Tahoma, sans-serif; }
.lf-l a:hover { background: #3a348a; }
.lf-l a[aria-current] { color: var(--sunflower, #fdcb5e); font-weight: bold; }
.lf-b:focus-visible, .lf-l a:focus-visible { outline: 3px solid var(--cyan, #44e4ff); outline-offset: -3px; }
@media (max-width: 700px) { header.top { column-gap: 12px; } }      /* the flag button beside the title on a phone (the landing page's top bar has its own gap) */
</style>
<!-- /lang:flags-head -->
</head>
<body>
<a class="skip" href="#missions">Skip to the missions</a>
<div class="site" id="top">
<header class="masthead">
<div class="top">
  <a class="wordmark" href="/"><img src="/assets/img/cate-icon.png" width="32" height="32" alt="">No One Lives Forever</a>
  <!-- lang:flags --><div class="lf"><svg class="lf-s" width="0" height="0" aria-hidden="true"><defs><clipPath id="lf-x"><path d="M30 15h30v15zv15H0zH0V0zV0h30z"/></clipPath></defs><symbol id="lf-en" viewBox="0 0 60 30" preserveAspectRatio="none"><path fill="#012169" d="M0 0h60v30H0z"/><path stroke="#fff" stroke-width="6" d="M0 0l60 30m0-30L0 30"/><path stroke="#c8102e" stroke-width="4" d="M0 0l60 30m0-30L0 30" clip-path="url(#lf-x)"/><path stroke="#fff" stroke-width="10" d="M30 0v30M0 15h60"/><path stroke="#c8102e" stroke-width="6" d="M30 0v30M0 15h60"/></symbol><symbol id="lf-de" viewBox="0 0 3 2"><path fill="#ffce00" d="M0 0h3v2H0z"/><path fill="#d00" d="M0 0h3v1.333H0z"/><path fill="#000" d="M0 0h3v.667H0z"/></symbol><symbol id="lf-fr" viewBox="0 0 3 2"><path fill="#ef4135" d="M0 0h3v2H0z"/><path fill="#fff" d="M0 0h2v2H0z"/><path fill="#0055a4" d="M0 0h1v2H0z"/></symbol><symbol id="lf-es" viewBox="0 0 3 2"><path fill="#aa151b" d="M0 0h3v2H0z"/><path fill="#f1bf00" d="M0 .5h3v1H0z"/></symbol><symbol id="lf-it" viewBox="0 0 3 2"><path fill="#ce2b37" d="M0 0h3v2H0z"/><path fill="#fff" d="M0 0h2v2H0z"/><path fill="#009246" d="M0 0h1v2H0z"/></symbol><symbol id="lf-ru" viewBox="0 0 3 2"><path fill="#d52b1e" d="M0 0h3v2H0z"/><path fill="#0039a6" d="M0 0h3v1.333H0z"/><path fill="#fff" d="M0 0h3v.667H0z"/></symbol></svg><button class="lf-b" type="button" popovertarget="lf-l" aria-label="Languages: English" title="Languages: English"><svg class="lf-f" aria-hidden="true"><use href="#lf-en"/></svg></button><ul class="lf-l" id="lf-l" popover onclick="var a=event.target.closest('a[lang]');if(a)try{localStorage.setItem('nolf.lang',a.lang)}catch(e){}"><li><a href="/" hreflang="en" lang="en" title="English" aria-label="English" aria-current="page"><svg class="lf-f" aria-hidden="true"><use href="#lf-en"/></svg><span>English</span></a></li><li><a href="/de/" hreflang="de" lang="de" title="Deutsch" aria-label="Deutsch"><svg class="lf-f" aria-hidden="true"><use href="#lf-de"/></svg><span>Deutsch</span></a></li><li><a href="/fr/" hreflang="fr" lang="fr" title="Français" aria-label="Français"><svg class="lf-f" aria-hidden="true"><use href="#lf-fr"/></svg><span>Français</span></a></li><li><a href="/es/" hreflang="es" lang="es" title="Español" aria-label="Español"><svg class="lf-f" aria-hidden="true"><use href="#lf-es"/></svg><span>Español</span></a></li><li><a href="/it/" hreflang="it" lang="it" title="Italiano" aria-label="Italiano"><svg class="lf-f" aria-hidden="true"><use href="#lf-it"/></svg><span>Italiano</span></a></li><li><a href="/ru/" hreflang="ru" lang="ru" title="Русский" aria-label="Русский"><svg class="lf-f" aria-hidden="true"><use href="#lf-ru"/></svg><span>Русский</span></a></li></ul></div><!-- /lang:flags -->
  <button class="bevel menu" type="button" id="menu-btn" aria-expanded="false" aria-controls="menu">Menu</button>
  <nav aria-label="Sections">
    <ul id="menu">
      <li><a class="bevel" href="#missions">Missions</a></li>
      <li><a class="bevel" href="#game">The game</a></li>
      <li><a class="bevel" href="#controls">Controls</a></li>
      <li><a class="bevel" href="#new">What's new</a></li>
      <li><a class="bevel" href="/making-of/">Making of</a></li>
      <li><a class="bevel" href="/chat/">Chat</a></li>
      <li><a class="bevel go" href="/play/">&#9654; Play</a></li>
      <li><button class="bevel acct-open" type="button" id="acct-btn">Sign in</button></li>
    </ul>
  </nav>
</div>
</header>
<aside class="ticker" aria-label="UNITY bulletin">
  <div><p>UNITY BULLETIN ✶ All 16 missions playable in your browser, the Game of the Year bonus included ✶ <span class="kb">Esc pauses the game ✶ right click uses things and zooms a scope ✶ </span><span class="tt">touch and controller play are new ✶ </span> make an account to keep your saves on any computer ✶ H.A.R.M. denies everything ✶</p><p aria-hidden="true">UNITY BULLETIN ✶ All 16 missions playable in your browser, the Game of the Year bonus included ✶ <span class="kb">Esc pauses the game ✶ right click uses things and zooms a scope ✶ </span><span class="tt">touch and controller play are new ✶ </span> make an account to keep your saves on any computer ✶ H.A.R.M. denies everything ✶</p></div>
</aside>


<main>
<div class="hero">
  <figure class="tv">
    <div class="cabinet">
      <div class="bezel"><div class="screen">
        <video id="reel" muted loop playsinline preload="none" width="960" height="720" poster="/assets/video/montage-poster.webp" aria-describedby="reel-about"><source src="/assets/video/montage-d744284e.webm" type="video/webm"><source src="/assets/video/montage-c9860b13.mp4" type="video/mp4"></video>
      </div></div>
      <p class="sr" id="reel-about">A 90-second montage of the game, captured in this port: Cate Archer in gunfights, chases and cutscenes across the 16 missions.</p>
      <div class="side">
        <span class="plate" aria-hidden="true">UNITY</span>
        <button class="knob" id="picture" type="button" aria-pressed="true"><i aria-hidden="true"></i>Picture</button>
        <button class="knob" id="sound" type="button" aria-pressed="false"><i aria-hidden="true"></i>Sound</button>
        <span class="grille" aria-hidden="true"></span>
      </div>
    </div>
  </figure>
  <div class="panel">
    <h1>Cate Archer is back on duty.</h1>
    <p>No One Lives Forever, the 1960s spy classic from 2000: every mission and the Game of the Year extras, right here in your browser. Nothing to install.</p>
    <a class="play" href="/play/"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2l14 8-14 8z"/></svg><span>Play now</span></a>
    <p class="native" hidden></p>
    <!-- A browser that prefers one of the site's other languages (the first of navigator.languages the site has, as the game page decides): one tap to the game in it and a
         link to its page. No redirect: shared links and search engines keep this page, and its hreflang alternates stay as they are (landing-check L1). -->
    <script>(() => { const L = { de: ['Auf Deutsch spielen', 'Diese Seite auf Deutsch'], fr: ['Jouer en français', 'Cette page en français'], es: ['Jugar en español', 'Esta página en español'], it: ['Gioca in italiano', 'Questa pagina in italiano'], ru: ['Играть на русском', 'Эта страница на русском'] },
      c = (navigator.languages || []).map((l) => l.split('-')[0].toLowerCase()).find((x) => x == 'en' || L[x]), p = document.querySelector('.native');
      if (L[c]) { p.lang = c; p.innerHTML = `<a class="bevel go" href="/play/?lang=${c}" hreflang="${c}">&#9654; ${L[c][0]}</a><a href="/${c}/" hreflang="${c}">${L[c][1]}</a>`; p.hidden = false; } })();</script>
    <p class="small again" hidden></p>
    <div class="hero-btns">
      <a class="bevel" id="newgame" href="/play/" hidden>New game</a>
      <a class="bevel" href="#missions">Choose a mission</a>
      <button class="bevel acct-open saved" type="button" title="Saved games stay in this browser; an account keeps them on any computer">Save to an account</button>
    </div>
    <section class="mini" aria-label="Music player">
      <div class="lcd"><span class="eq" aria-hidden="true"><b></b><b></b><b></b><b></b></span><span class="name trk">A1 Main theme, menu</span><span class="time clk">0:00</span></div>
      <div class="deck">
        <button class="bevel" type="button" data-act="prev" aria-label="Previous track"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h2v12H2zM15 2v12L5 8z"/></svg></button>
        <button class="bevel" type="button" data-act="play" aria-label="Play the music"><svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2l11 6-11 6z"/></svg><svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg></button>
        <button class="bevel" type="button" data-act="next" aria-label="Next track"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 2h2v12h-2zM1 2v12l10-6z"/></svg></button>
        <button class="bevel list" type="button" data-act="open" aria-haspopup="dialog" aria-controls="juke">Jukebox <span class="rc">48<span class="sr"> records</span></span></button>
      </div>
    </section>
    <form class="upd slim" method="post" action="/api/updates/subscribe" novalidate>
      <label for="upd-0">Get an email when there is news</label>
      <div class="row"><input id="upd-0" name="email" aria-describedby="upd-0-msg" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"><button class="bevel" type="submit">Email me</button></div>
      <label class="hp" hidden>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
      <p class="fine">One email on a day with something new. Nothing else. Unsubscribe in one click.</p>
      <p class="msg" id="upd-0-msg" role="status" aria-live="polite"></p>
    </form>
  </div>
</div>

<section id="missions" aria-labelledby="missions-h">
  <h2 id="missions-h">Missions</h2>
  <p class="lede">All 16 missions and their 65 levels, in story order, plus the chapters made for the PlayStation 2. Where an interlude or training level leads into a mission, it is listed with it. <span class="desk">Turn a photo over for its briefing, pick</span><span class="tch">The briefing is under each photo. Pick</span> a part to start right there; new agents start with <a href="/play/?world=T01S01&amp;skipmenu=1">the training</a>.</p>
  <ol class="missions">
  <li class="mission ps2" id="ps2" data-levels="THIEFMISSION1 THIEFMISSION2 THIEFMISSION3">
    <div class="pic"><a class="photo" href="/play/?world=THIEFMISSION1&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m03.webp" width="180" height="148" alt=""></a><p class="brief">Nine years ago, a young Cate Archer the cat burglar. A chapter made for the PlayStation 2 version, never on PC until now.<b>Click to play</b></p></div>
    <h3><small class="ps2-label"><img class="ps2-logo" src="/assets/img/ps2-logo.svg" width="70" height="21" alt="PlayStation 2"> exclusive <b class="new">New!</b></small>Nine Years Ago</h3>
    <p class="where">The cat-burglar flashbacks</p>
    <p class="parts"><a href="/play/?world=THIEFMISSION1&amp;skipmenu=1" aria-label="Nine Years Ago, part 1">1</a><a href="/play/?world=THIEFMISSION2&amp;skipmenu=1" aria-label="Nine Years Ago, part 2">2</a><a href="/play/?world=THIEFMISSION3&amp;skipmenu=1" aria-label="Nine Years Ago, part 3">3</a></p>
  </li>
  <li class="mission ps2" id="ps2-grounds" data-levels="PS2M07S03A PS2M07S03B">
    <div class="pic"><a class="photo" href="/play/?world=PS2M07S03A&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m07.webp" width="180" height="148" alt=""></a><p class="brief">The PlayStation 2 version of Mission 7 goes further than the PC game: under the Dumas mansion there is a shooting gallery and a hidden complex of lifts.<b>Click to play</b></p></div>
    <h3><small class="ps2-label"><img class="ps2-logo" src="/assets/img/ps2-logo.svg" width="70" height="21" alt="PlayStation 2"> exclusive <b class="new">New!</b></small>A Man of Influence: the training grounds</h3>
    <p class="where">Under the Dumas mansion</p>
    <p class="parts"><a href="/play/?world=PS2M07S03A&amp;skipmenu=1" aria-label="The training grounds, part 1">1</a><a href="/play/?world=PS2M07S03B&amp;skipmenu=1" aria-label="The training grounds, part 2">2</a></p>
  </li>
  <li class="mission" id="m01" data-levels="M01S01 M01S02 M01S03 M01S04">
    <div class="pic"><a class="photo" href="/play/?world=M01S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m01.webp" width="180" height="148" alt=""></a><p class="brief">An American diplomat has been marked for death in Morocco. Can Cate and Bruno stop the assassins before it&rsquo;s too late?<b>Click to play</b></p></div>
    <h3><small>Mission 1</small>Misfortune in Morocco</h3>
    <p class="where">Morocco</p>
    <p class="parts"><a href="/play/?world=M01S01&amp;skipmenu=1" aria-label="Mission 1, part 1">1</a><a href="/play/?world=M01S02&amp;skipmenu=1" aria-label="Mission 1, part 2">2</a><a href="/play/?world=M01S03&amp;skipmenu=1" aria-label="Mission 1, part 3">3</a><a href="/play/?world=M01S04&amp;skipmenu=1" aria-label="Mission 1, part 4">4</a></p>
    <p class="interlude"><span class="lbl">Training:</span> <a href="/play/?world=T01S01&amp;skipmenu=1">The Assignment</a><span class="c">, </span><a href="/play/?world=T01S02&amp;skipmenu=1">part 2</a><span class="c">, </span><a href="/play/?world=T01S03&amp;skipmenu=1">part 3</a></p>
  </li>
  <li class="mission" id="m02" data-levels="M02S01 M02S02 M02S03">
    <div class="pic"><a class="photo" href="/play/?world=M02S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m02.webp" width="180" height="148" alt=""></a><p class="brief">An East German scientist promises classified information in exchange for political asylum. The trick will be to get inside the heavily fortified facility in which he&rsquo;s being kept, locate him, and get him out alive.<b>Click to play</b></p></div>
    <h3><small>Mission 2</small>Berlin by Night</h3>
    <p class="where">East Germany</p>
    <p class="parts"><a href="/play/?world=M02S01&amp;skipmenu=1" aria-label="Mission 2, part 1">1</a><a href="/play/?world=M02S02&amp;skipmenu=1" aria-label="Mission 2, part 2">2</a><a href="/play/?world=M02S03&amp;skipmenu=1" aria-label="Mission 2, part 3">3</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T02S01&amp;skipmenu=1">Requiem for a Spy</a></p>
  </li>
  <li class="mission" id="m03" data-levels="M03S01 M03S02">
    <div class="pic"><a class="photo" href="/play/?world=M03S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m03.webp" width="180" height="148" alt=""></a><p class="brief">During the flight to Paris, Cate spies an opportunity to ply the good doctor for information on his research. What secrets can she charm from him?<b>Click to play</b></p></div>
    <h3><small>Mission 3</small>Unexpected Turbulence</h3>
    <p class="where">A flight to Paris</p>
    <p class="parts"><a href="/play/?world=M03S01&amp;skipmenu=1" aria-label="Mission 3, part 1">1</a><a href="/play/?world=M03S02&amp;skipmenu=1" aria-label="Mission 3, part 2">2</a></p>
  </li>
  <li class="mission" id="m04" data-levels="M04S01 M04S02">
    <div class="pic"><a class="photo" href="/play/?world=M04S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m04.webp" width="180" height="148" alt=""></a><p class="brief">Thomas Goodman, a UNITY operative from the American branch, may have information pertaining to the doctor&rsquo;s abduction. Cate must rendezvous with Goodman in Hamburg and see what he has to offer.<b>Click to play</b></p></div>
    <h3><small>Mission 4</small>Rendezvous in Hamburg</h3>
    <p class="where">Hamburg</p>
    <p class="parts"><a href="/play/?world=M04S01&amp;skipmenu=1" aria-label="Mission 4, part 1">1</a><a href="/play/?world=M04S02&amp;skipmenu=1" aria-label="Mission 4, part 2">2</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T03S01&amp;skipmenu=1">Care to Explain?</a></p>
  </li>
  <li class="mission" id="m05" data-levels="M05S01 M05S02 M05S03 M05S04 M05S05">
    <div class="pic"><a class="photo" href="/play/?world=M05S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m05.webp" width="180" height="148" alt=""></a><p class="brief">The trail leads to a Finnish cargo freighter. Getting aboard won&rsquo;t be easy, but it may be the only way to uncover H.A.R.M.&rsquo;s scheme and get the doctor back.<b>Click to play</b></p></div>
    <h3><small>Mission 5</small>A Tenuous Lead</h3>
    <p class="where">A Finnish cargo freighter</p>
    <p class="parts"><a href="/play/?world=M05S01&amp;skipmenu=1" aria-label="Mission 5, part 1">1</a><a href="/play/?world=M05S02&amp;skipmenu=1" aria-label="Mission 5, part 2">2</a><a href="/play/?world=M05S03&amp;skipmenu=1" aria-label="Mission 5, part 3">3</a><a href="/play/?world=M05S04&amp;skipmenu=1" aria-label="Mission 5, part 4">4</a><a href="/play/?world=M05S05&amp;skipmenu=1" aria-label="Mission 5, part 5">5</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T04S01&amp;skipmenu=1">Visit to Santa&rsquo;s Workshop</a></p>
  </li>
  <li class="mission" id="m06" data-levels="M06S01 M06S02 M06S03">
    <div class="pic"><a class="photo" href="/play/?world=M06S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m06.webp" width="180" height="148" alt=""></a><p class="brief">Cate heads back to her hotel in hopes that Agent Goodman has left a message for her there. Once she contacts him, they can plan their next step.<b>Click to play</b></p></div>
    <h3><small>Mission 6</small>The Dive</h3>
    <p class="where">The hotel, then a dive</p>
    <p class="parts"><a href="/play/?world=M06S01&amp;skipmenu=1" aria-label="Mission 6, part 1">1</a><a href="/play/?world=M06S02&amp;skipmenu=1" aria-label="Mission 6, part 2">2</a><a href="/play/?world=M06S03&amp;skipmenu=1" aria-label="Mission 6, part 3">3</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T05S01&amp;skipmenu=1">H.A.R.M.&rsquo;s Promise</a></p>
  </li>
  <li class="mission" id="m07" data-levels="M07S01 M07S02 M07S03">
    <div class="pic"><a class="photo" href="/play/?world=M07S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m07.webp" width="180" height="148" alt=""></a><p class="brief">The evidence points to Baron Archibald Dumas, a reclusive British tycoon and renowned safari hunter. Cate and Tom must make contact with him and try to ascertain his involvement.<b>Click to play</b></p></div>
    <h3><small>Mission 7</small>A Man of Influence</h3>
    <p class="parts"><a href="/play/?world=M07S01&amp;skipmenu=1" aria-label="Mission 7, part 1">1</a><a href="/play/?world=M07S02&amp;skipmenu=1" aria-label="Mission 7, part 2">2</a><a href="/play/?world=M07S03&amp;skipmenu=1" aria-label="Mission 7, part 3">3</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T06S01&amp;skipmenu=1">If Our Demands Are Not Met</a></p>
  </li>
  <li class="mission" id="m08" data-levels="M08S01 M08S02 M08S03 M08S04 M08S05 M08S06">
    <div class="pic"><a class="photo" href="/play/?world=M08S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m08.webp" width="180" height="148" alt=""></a><p class="brief">Cate&rsquo;s mission is to infiltrate the Dumas corporate headquarters, break into the safe, and photograph any useful documents contained within. The only trick is getting past all the state of the art security measures.<b>Click to play</b></p></div>
    <h3><small>Mission 8</small>Safecracker</h3>
    <p class="where">The Dumas corporate headquarters</p>
    <p class="parts"><a href="/play/?world=M08S01&amp;skipmenu=1" aria-label="Mission 8, part 1">1</a><a href="/play/?world=M08S02&amp;skipmenu=1" aria-label="Mission 8, part 2">2</a><a href="/play/?world=M08S03&amp;skipmenu=1" aria-label="Mission 8, part 3">3</a><a href="/play/?world=M08S04&amp;skipmenu=1" aria-label="Mission 8, part 4">4</a><a href="/play/?world=M08S05&amp;skipmenu=1" aria-label="Mission 8, part 5">5</a><a href="/play/?world=M08S06&amp;skipmenu=1" aria-label="Mission 8, part 6">6</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T07S01&amp;skipmenu=1">Further Investigation Required</a></p>
  </li>
  <li class="mission" id="m09" data-levels="M09S01 M09S02 M09S03">
    <div class="pic"><a class="photo" href="/play/?world=M09S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m09.webp" width="180" height="148" alt=""></a><p class="brief">With Doctor Schenker possibly within UNITY&rsquo;s grasp at last, Cate heads to North America for a train ride into danger.<b>Click to play</b></p></div>
    <h3><small>Mission 9</small>Rescue Attempt</h3>
    <p class="where">A train in North America</p>
    <p class="parts"><a href="/play/?world=M09S01&amp;skipmenu=1" aria-label="Mission 9, part 1">1</a><a href="/play/?world=M09S02&amp;skipmenu=1" aria-label="Mission 9, part 2">2</a><a href="/play/?world=M09S03&amp;skipmenu=1" aria-label="Mission 9, part 3">3</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T08S01&amp;skipmenu=1">An Ounce of Hope, A Pound of Despair</a></p>
  </li>
  <li class="mission" id="m10" data-levels="M10S01 M10S02 M10S03 M10S04">
    <div class="pic"><a class="photo" href="/play/?world=M10S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m10.webp" width="180" height="148" alt=""></a><p class="brief">Cate ventures into a mysterious tropical paradise in search of answers.<b>Click to play</b></p></div>
    <h3><small>Mission 10</small>Trouble in the Tropics</h3>
    <p class="where">A tropical island</p>
    <p class="parts"><a href="/play/?world=M10S01&amp;skipmenu=1" aria-label="Mission 10, part 1">1</a><a href="/play/?world=M10S02&amp;skipmenu=1" aria-label="Mission 10, part 2">2</a><a href="/play/?world=M10S03&amp;skipmenu=1" aria-label="Mission 10, part 3">3</a><a href="/play/?world=M10S04&amp;skipmenu=1" aria-label="Mission 10, part 4">4</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T09S01&amp;skipmenu=1">A Stern Warning</a></p>
  </li>
  <li class="mission" id="m11" data-levels="M11S01 M11S02">
    <div class="pic"><a class="photo" href="/play/?world=M11S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m11.webp" width="180" height="148" alt=""></a><p class="brief">Cate follows a hunch into orbit in her efforts to retrieve the antidote for H.A.R.M.&rsquo;s deadly reagent.<b>Click to play</b></p></div>
    <h3><small>Mission 11</small>Low Earth Orbit</h3>
    <p class="where">A space station in orbit</p>
    <p class="parts"><a href="/play/?world=M11S01&amp;skipmenu=1" aria-label="Mission 11, part 1">1</a><a href="/play/?world=M11S02&amp;skipmenu=1" aria-label="Mission 11, part 2">2</a></p>
  </li>
  <li class="mission" id="m12" data-levels="M12S01 M12S02 M12S03 M12S04">
    <div class="pic"><a class="photo" href="/play/?world=M12S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m12.webp" width="180" height="148" alt=""></a><p class="brief">Cate finds herself on the trail of the baroness high in the German Alps. If her theories are correct, the baroness may lead her to the list.<b>Click to play</b></p></div>
    <h3><small>Mission 12</small>Alpine Intrigue</h3>
    <p class="where">The German Alps</p>
    <p class="parts"><a href="/play/?world=M12S01&amp;skipmenu=1" aria-label="Mission 12, part 1">1</a><a href="/play/?world=M12S02&amp;skipmenu=1" aria-label="Mission 12, part 2">2</a><a href="/play/?world=M12S03&amp;skipmenu=1" aria-label="Mission 12, part 3">3</a><a href="/play/?world=M12S04&amp;skipmenu=1" aria-label="Mission 12, part 4">4</a></p>
    <p class="interlude"><span class="lbl">Interlude:</span> <a href="/play/?world=T10S01&amp;skipmenu=1">Good Luck and God Speed</a></p>
  </li>
  <li class="mission" id="m13" data-levels="M13S01 M13S02 M13S03 M13S04">
    <div class="pic"><a class="photo" href="/play/?world=M13S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m13.webp" width="180" height="148" alt=""></a><p class="brief">With time running out, Cate infiltrates the Dumas&rsquo; chateau, braving the elements and overwhelming odds in a desperate bid for victory.<b>Click to play</b></p></div>
    <h3><small>Mission 13</small>The Indomitable Cate Archer</h3>
    <p class="where">The Dumas chateau</p>
    <p class="parts"><a href="/play/?world=M13S01&amp;skipmenu=1" aria-label="Mission 13, part 1">1</a><a href="/play/?world=M13S02&amp;skipmenu=1" aria-label="Mission 13, part 2">2</a><a href="/play/?world=M13S03&amp;skipmenu=1" aria-label="Mission 13, part 3">3</a><a href="/play/?world=M13S04&amp;skipmenu=1" aria-label="Mission 13, part 4">4</a></p>
  </li>
  <li class="mission" id="m14" data-levels="M14S01 M14S02">
    <div class="pic"><a class="photo" href="/play/?world=M14S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m14.webp" width="180" height="148" alt=""></a><p class="brief">Cate has the list, but she still has to deliver it. Can she get off the mountain before disaster strikes?<b>Click to play</b></p></div>
    <h3><small>Mission 14</small>A Very Large Explosion</h3>
    <p class="where">The mountain</p>
    <p class="parts"><a href="/play/?world=M14S01&amp;skipmenu=1" aria-label="Mission 14, part 1">1</a><a href="/play/?world=M14S02&amp;skipmenu=1" aria-label="Mission 14, part 2">2</a></p>
  </li>
  <li class="mission" id="m15" data-levels="M15S01 M15S02">
    <div class="pic"><a class="photo" href="/play/?world=M15S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m15.webp" width="180" height="148" alt=""></a><p class="brief">Triumphant but exhausted, Cate reports in and prepares to make her way back home. There are many questions left unanswered, but life is rarely as neat and orderly as we want it to be.<b>Click to play</b></p></div>
    <h3><small>Mission 15</small>Such is the Nature of Revenge</h3>
    <p class="parts"><a href="/play/?world=M15S01&amp;skipmenu=1" aria-label="Mission 15, part 1">1</a><a href="/play/?world=M15S02&amp;skipmenu=1" aria-label="Mission 15, part 2">2</a></p>
  </li>
  <li class="mission" id="m16" data-levels="GOTY/M16S01 GOTY/M16S02 GOTY/M16S03 GOTY/M16S04">
    <div class="pic"><a class="photo" href="/play/?world=GOTY/M16S01&amp;skipmenu=1" tabindex="-1" aria-hidden="true"><img src="/assets/img/missions/m16.webp" width="180" height="148" alt=""></a><p class="brief">Now that the world is out of H.A.R.M.&rsquo;s way, Cate is sent on a well-deserved vacation.<b>Click to play</b></p></div>
    <h3><small>Mission 16 <b class="new">New!</b></small>Rest and Relaxation</h3>
    <p class="where">A vacation island</p>
    <p class="parts"><a href="/play/?world=GOTY/M16S01&amp;skipmenu=1" aria-label="Mission 16, part 1">1</a><a href="/play/?world=GOTY/M16S02&amp;skipmenu=1" aria-label="Mission 16, part 2">2</a><a href="/play/?world=GOTY/M16S03&amp;skipmenu=1" aria-label="Mission 16, part 3">3</a><a href="/play/?world=GOTY/M16S04&amp;skipmenu=1" aria-label="Mission 16, part 4">4</a></p>
  </li>
  </ol>
</section>

<section id="screens" aria-labelledby="screens-h">
  <h2 id="screens-h">Screenshots</h2>
  <p class="lede">Taken in this browser version of the game. Click a picture to see it full size.</p>
  <figure class="lead">
    <a href="/assets/img/shots/opening-full.webp"><img src="/assets/img/shots/opening.webp" width="1440" height="540" loading="lazy"
      alt="A bald man in sunglasses and a dark suit holds out a red flower in front of a snowy cabin at night."></a>
    <figcaption>The Assignment: the game's opening scene.</figcaption>
  </figure>
  <ul class="shots">
    <li><a href="/assets/img/shots/berlin-full.webp"><img src="/assets/img/shots/berlin.webp" width="720" height="405" loading="lazy" alt="A lamp-lit Berlin street at night, seen over a silenced pistol."></a><span>Berlin by Night</span></li>
    <li><a href="/assets/img/shots/hamburg-full.webp"><img src="/assets/img/shots/hamburg.webp" width="720" height="405" loading="lazy" alt="A queue outside a neon-lit Hamburg nightclub, Das Einsame Valkyrie."></a><span>Rendezvous in Hamburg</span></li>
    <li><a href="/assets/img/shots/alps-full.webp"><img src="/assets/img/shots/alps.webp" width="720" height="405" loading="lazy" alt="A snowy Alpine village square with a Christmas tree and fairy lights, seen over a pistol."></a><span>Alpine Intrigue</span></li>
    <li><a href="/assets/img/shots/orbit-full.webp"><img src="/assets/img/shots/orbit.webp" width="720" height="405" loading="lazy" alt="Cate Archer on a catwalk inside the H.A.R.M. space station."></a><span>Low Earth Orbit</span></li>
    <li><a href="/assets/img/shots/morocco-courtyard-full.webp"><img src="/assets/img/shots/morocco-courtyard.webp" width="720" height="405" loading="lazy" alt="Cate Archer and two guards in a Moorish arcade with red doors."></a><span>Misfortune in Morocco</span></li>
    <li><a href="/assets/img/shots/airliner-full.webp"><img src="/assets/img/shots/airliner.webp" width="720" height="405" loading="lazy" alt="Cate Archer and a scientist in the cabin of an airliner, a map of Europe on the wall."></a><span>Unexpected Turbulence</span></li>
    <li><a href="/assets/img/shots/tropics-full.webp"><img src="/assets/img/shots/tropics.webp" width="720" height="405" loading="lazy" alt="Cate Archer beside stacked H.A.R.M. crates in an overgrown jungle temple."></a><span>Trouble in the Tropics</span></li>
    <li><a href="/assets/img/shots/unity-hq-full.webp"><img src="/assets/img/shots/unity-hq.webp" width="720" height="405" loading="lazy" alt="Cate Archer behind the UNITY emblem sculpture in the agency's headquarters."></a><span>UNITY headquarters</span></li>
  </ul>
</section>

<section id="game" aria-labelledby="game-h">
  <h2 id="game-h">The game</h2>
  <div class="game">
    <div>
      <p>It is 1966. Cate Archer, a former cat burglar, is UNITY's newest operative and the only woman in its field service. When UNITY's agents start turning up dead, she is sent after H.A.R.M., the criminal organisation behind it all: from Morocco to Berlin, the Alps, the bottom of the sea and low Earth orbit.</p>
      <p>No One Lives Forever was made by Monolith Productions and published by Fox Interactive in 2000. The Game of the Year Edition followed in 2001 with an extra mission. It was loved for its writing, its music and its gadgets, and it has been hard to buy or play for a long time.</p>
      <p>Here it runs from the original game files: the same levels, cutscenes, voices and music, in your browser.</p>
    </div>
    <div class="side">
    <img class="henchmen" src="/assets/img/henchmen.webp" width="256" height="256" loading="lazy" alt="Three H.A.R.M. villains from the game's menu art: a stout woman in a dirndl, a giant Scotsman in a kilt and a thin man in a suit.">
    </div>
  <div class="awardrow">
    <p>At the end of every mission, UNITY hands out awards. A few of the game's own:</p>
    <ul class="awards">
      <li><b>Thanks For Not Getting Hurt Award</b>Issued by Mr. Jones, Chief of UNITY</li>
      <li><b>Ammunition Conservation Award</b>Issued by the UNITY Finance Committee</li>
      <li><b>Gold Coin for Sneakiness</b>Issued by the Thieves Guild of London</li>
    </ul>
  </div>
  </div>
</section>

<section id="new" aria-labelledby="new-h">
  <h2 id="new-h">What's new</h2>
  <!-- whats-new:start (tools/whats-new.py) -->
  <ol class="news">
    <li><time datetime="2026-11-18">18 November 2026</time><h3>Fixes: subtitles, a stair trap, missing console panels, faster fades</h3><p>Subtitles no longer show long lines under letters such as p, q and j. A trap at a spiral stair rail in Mission 7 is gone. Animated panels on consoles and walls, missing in 17 levels, are drawn again. The fade at the start and end of a level takes far less of your computer. In the PS2 levels the wine crate and eight other pictures are sharper, and on touch screens the Skip button moves out of the subtitles.</p></li>
    <li><time datetime="2026-11-17">17 November 2026</time><h3>Zoom out by touch, and steadier driving with a controller</h3><p>On a phone or tablet, a Zoom out button appears while you look through a scope. With a controller, the motorcycle and snowmobile go straight until you push the stick well to the side. iPads and iPhones on the desktop site now get the touch controls.</p></li>
    <li><time datetime="2026-11-17">17 November 2026</time><h3>The game survives a graphics crash, and sound always starts</h3><p>If the browser takes the graphics away in the middle of a level, the game now saves and comes back by itself where you were, instead of asking you to reload. Sound starts on your first click or key, even while the level is loading, and comes back if the browser pauses it.</p></li>
    <li><time datetime="2026-11-17">17 November 2026</time><h3>Fixes from your reports</h3><p>The game no longer stops with an &quot;Engine trap&quot; on some level changes (Mission 6 and Mission 10), a network hiccup while loading no longer ends the game, and every language is a button on the loading screen and in the pause menu, so a German browser can switch to English. The picture of a found item says &quot;Press E to close&quot;, and the crane&#x27;s crate in Mission 5 crushes the man under it again.</p></li>
  </ol>
  <p><a class="bevel" href="/whats-new/">See all 44 updates</a></p>
  <!-- whats-new:end -->
  <form class="upd" method="post" action="/api/updates/subscribe" novalidate>
    <label for="upd-1">Get an email when there is news</label>
    <div class="row"><input id="upd-1" name="email" aria-describedby="upd-1-msg" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"><button class="bevel" type="submit">Email me</button></div>
    <label class="hp" hidden>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
    <p class="fine">One email on a day with something new. Nothing else. Unsubscribe in one click.</p>
    <p class="msg" id="upd-1-msg" role="status" aria-live="polite"></p>
  </form>
</section>

<section id="making" aria-labelledby="making-h">
  <h2 id="making-h">How this was made</h2>
  <div class="making">
    <p>The game's engine was never released, so we wrote a new one, with AI agents, in ten days, and checked it frame by frame against the original game. It went wrong in every way you can imagine. <a href="/making-of/">Read the whole story</a>, with the technical files for anyone who wants the detail.</p>
    <p><a class="bevel" href="/making-of/">Read how we rebuilt the game</a></p>
  </div>
</section>

<section id="gadgets" aria-labelledby="gadgets-h">
  <h2 id="gadgets-h">Gadgets</h2>
  <p class="lede">Standard issue from Santa's Workshop, UNITY's gadget lab. The descriptions are the game's own.</p>
  <ul class="gadgets">
    <li><span class="slot"><img src="/assets/img/gadgets/perfsleep.webp" width="192" height="192" alt=""></span><span><b>Perfume</b><q>Capable of incapacitating an adult moose, let alone the standard, garden variety hoodlum.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/lipimpact.webp" width="192" height="192" alt=""></span><span><b>Lipstick</b><q>A deadly explosive disguised as women's lipstick.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/sunglasses.webp" width="192" height="192" alt=""></span><span><b>Sunglasses</b><q>These perfectly ordinary-looking sunglasses have been fitted with a zoomable spy camera.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/poodle.webp" width="192" height="192" alt=""></span><span><b>Robot Poodle</b><q>Mechanized poodle.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/lockpick.webp" width="192" height="192" alt=""></span><span><b>Barrette</b><q>A fashionable plastic barrette with a retractable lockpick.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/zipcord.webp" width="192" height="192" alt=""></span><span><b>Belt buckle</b><q>What appears to be a stylish belt buckle is actually a short range zipcord.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/lighter.webp" width="192" height="192" alt=""></span><span><b>Cigarette lighter</b><q>Just an ordinary, run-of-the-mill… cigarette lighter.</q></span></li>
    <li><span class="slot"><img src="/assets/img/gadgets/coin.webp" width="192" height="192" alt=""></span><span><b>Coin</b><q>It's a coin. Not much more to say about it, is there?</q></span></li>
  </ul>
</section>

<section id="controls" aria-labelledby="controls-h">
  <h2 id="controls-h">Controls</h2>
  <p class="lede">Play with a keyboard and mouse, by touch on a phone or tablet, or with a game controller. The keyboard and mouse controls are the game's own defaults, as printed on the reference card. Every control can be changed: pause, then Controls and Customize, for any key, mouse button or wheel direction, the controller's buttons, and the touch buttons (which you can also move and resize).</p>
  <p class="lede">New: touch and controller play. If something is off on your device, tell us (<button class="linkish bug-open" type="button">Report a problem</button>).</p>
  <div class="groups">
  <div class="group g-keys">
  <h3>With a keyboard and mouse</h3>
  <!--controls:keys-->
  <dl class="card">
    <div><dt>Move</dt><dd><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></dd></div>
    <div><dt>Look</dt><dd>Mouse</dd></div>
    <div><dt>Fire</dt><dd>Left button</dd></div>
    <div><dt>Use</dt><dd><kbd>E</kbd> or right button</dd></div>
    <div><dt>Scope zoom</dt><dd>Mouse wheel: up zooms in, down zooms out (or <kbd>N</kbd> and <kbd>M</kbd>)</dd></div>
    <div><dt>Reload</dt><dd><kbd>R</kbd> or middle button</dd></div>
    <div><dt>Switch weapon</dt><dd><kbd>1</kbd> to <kbd>0</kbd>, or <kbd>Shift</kbd> next and <kbd>]</kbd> previous</dd></div>
    <div><dt>Jump</dt><dd><kbd>Space</kbd></dd></div>
    <div><dt>Crouch</dt><dd><kbd>C</kbd></dd></div>
    <div><dt>Next ammo</dt><dd><kbd>Ctrl</kbd></dd></div>
    <div><dt>Mission objectives</dt><dd><kbd>O</kbd></dd></div>
    <div><dt>Stuck? Where to go next</dt><dd><kbd class="keys" data-key="H">Ctrl+Shift+H</kbd></dd></div>
    <div><dt>Cheats</dt><dd><kbd class="keys" data-key="G">Ctrl+Shift+G</kbd></dd></div>
    <div><dt>Show these controls</dt><dd><kbd class="keys" data-key="K">Ctrl+Shift+K</kbd></dd></div>
    <div><dt>Pause (and the game's menu)</dt><dd><kbd>Esc</kbd></dd></div>
    <div><dt>Quick save</dt><dd><kbd class="keys" data-key="S">Ctrl+Shift+S</kbd> or <kbd>F6</kbd></dd></div>
    <div><dt>Quick load</dt><dd><kbd>F9</kbd></dd></div>
    <div><dt>Full screen</dt><dd><kbd class="keys" data-key="F">Ctrl+Shift+F</kbd><span class="not-mac">, <kbd>F11</kbd></span></dd></div>
    <div><dt>Back to this page (saves first)</dt><dd><kbd class="keys" data-key="M">Ctrl+Shift+M</kbd>, &#9664; Mission select</dd></div>
    <div><dt>Report a bug</dt><dd><kbd class="keys" data-key="B">Ctrl+Shift+B</kbd></dd></div>
    <div><dt>Change any of these</dt><dd>Pause, then Controls and Customize: every key, mouse button and wheel direction, the controller and the touch buttons</dd></div>
  </dl>
  <!--/controls:keys-->
  <details>
    <summary>Cheat codes <span class="stamp">CLASSIFIED</span></summary>
    <p>Press <kbd>T</kbd>, type the code, press <kbd>Enter</kbd>.</p>
    <ul>
      <li><code>mpimyourfather</code> nobody can hurt you</li>
      <li><code>mpkingoftehmonstars</code> every weapon</li>
      <li><code>mpmaphole</code> skip to the next part</li>
    </ul>
  </details>
  </div>
  <div class="group g-touch">
  <h3>On a phone or tablet</h3>
  <!--controls:touch-->
  <figure class="fig fig-touch"><figcaption class="figno">Fig. 1 <span>Touch controls, held sideways</span></figcaption><div class="phone-w"><div class="phone"><div class="scr"><img src="/assets/img/controls/phone.webp" width="1688" height="780" alt="" loading="lazy" decoding="async"><svg class="ov" viewBox="0 0 844 390" role="img" aria-labelledby="ph-t"><title id="ph-t">A phone held sideways, showing the game with its touch controls: numbers 1 to 17 mark the stick and look zones on the left and right halves, Fire and Left fire, the round buttons around Fire, Zoom, and the icons in the top corners. Each number is explained in the list below.</title><rect class="zone" x="24" y="6" width="392" height="378" rx="14"/><rect class="zone" x="428" y="6" width="410" height="378" rx="14"/><g><rect class="chip" x="313" y="249" width="70" height="26" rx="3"/><text class="nm" x="332" y="262">Move</text><circle class="pin" cx="300" cy="262" r="16"/><text class="num" x="300" y="262" style="font-size:20px">1</text></g><g><rect class="chip" x="483" y="97" width="70" height="26" rx="3"/><text class="nm" x="502" y="110">Look</text><circle class="pin" cx="470" cy="110" r="16"/><text class="num" x="470" y="110" style="font-size:20px">2</text></g><g><circle class="rg" cx="759.2" cy="266.5" r="41"/><path class="ld" d="M812.3 326.1L786.5 297.1"/><rect class="chip" x="740" y="325" width="70" height="26" rx="3"/><text class="nm" x="750" y="338">Fire</text><circle class="pin" cx="823" cy="338" r="16"/><text class="num" x="823" y="338" style="font-size:20px">3</text></g><g><circle class="rg" cx="38.3" cy="313.8" r="31"/><path class="ld" d="M86.4 343.6L64.7 330.1"/><rect class="chip" x="113" y="339" width="122" height="26" rx="3"/><text class="nm" x="132" y="352">Left fire</text><circle class="pin" cx="100" cy="352" r="16"/><text class="num" x="100" y="352" style="font-size:20px">4</text></g><g><circle class="rg" cx="733.2" cy="186.6" r="25"/><path class="ld" d="M701.9 146.6L717.8 166.9"/><rect class="chip" x="609" y="121" width="70" height="26" rx="3"/><text class="nm" x="619" y="134">Jump</text><circle class="pin" cx="692" cy="134" r="16"/><text class="num" x="692" y="134" style="font-size:20px">5</text></g><g><circle class="rg" cx="785.2" cy="186.6" r="25"/><path class="ld" d="M799.9 150.8L794.7 163.5"/><rect class="chip" x="723" y="123" width="70" height="26" rx="3"/><text class="nm" x="733" y="136">Duck</text><circle class="pin" cx="806" cy="136" r="16"/><text class="num" x="806" y="136" style="font-size:20px">6</text></g><g><circle class="rg" cx="675.2" cy="266.5" r="25"/><path class="ld" d="M626 263.1L650.3 264.8"/><rect class="chip" x="507" y="249" width="90" height="26" rx="3"/><text class="nm" x="517" y="262">Reload</text><circle class="pin" cx="610" cy="262" r="16"/><text class="num" x="610" y="262" style="font-size:20px">7</text></g><g><circle class="rg" cx="691.2" cy="217.1" r="25"/><path class="ld" d="M650.9 201.7L667.8 208.2"/><rect class="chip" x="564" y="183" width="59" height="26" rx="3"/><text class="nm" x="574" y="196">Use</text><circle class="pin" cx="636" cy="196" r="16"/><text class="num" x="636" y="196" style="font-size:20px">8</text></g><g><circle class="rg" cx="691.2" cy="315.9" r="25"/><path class="ld" d="M641.7 325.1L666.6 320.5"/><rect class="chip" x="471" y="315" width="142" height="26" rx="3"/><text class="nm" x="481" y="328">Next weapon</text><circle class="pin" cx="626" cy="328" r="16"/><text class="num" x="626" y="328" style="font-size:20px">9</text></g><g><circle class="rg" cx="38.3" cy="255.8" r="25"/><path class="ld" d="M81.2 238.1L61.4 246.3"/><rect class="chip" x="109" y="219" width="70" height="26" rx="3"/><text class="nm" x="128" y="232">Zoom</text><circle class="pin" cx="96" cy="232" r="16"/><text class="num" x="96" y="232" style="font-size:20px">10</text></g><g><circle class="rg" cx="32.3" cy="132.9" r="25"/><path class="ld" d="M30.4 66L31.6 107.9"/><rect class="chip" x="43" y="37" width="70" height="26" rx="3"/><text class="nm" x="62" y="50">More</text><circle class="pin" cx="30" cy="50" r="16"/><text class="num" x="30" y="50" style="font-size:20px">11</text></g><g><circle class="rg" cx="84.3" cy="132.9" r="25"/><path class="ld" d="M102.6 98.2L95.9 110.8"/><rect class="chip" x="123" y="71" width="70" height="26" rx="3"/><text class="nm" x="142" y="84">Hint</text><circle class="pin" cx="110" cy="84" r="16"/><text class="num" x="110" y="84" style="font-size:20px">12</text></g><g><circle class="rg" cx="136.3" cy="132.9" r="25"/><path class="ld" d="M180 133L161.3 132.9"/><rect class="chip" x="209" y="120" width="70" height="26" rx="3"/><text class="nm" x="228" y="133">Save</text><circle class="pin" cx="196" cy="133" r="16"/><text class="num" x="196" y="133" style="font-size:20px">13</text></g><g><circle class="rg" cx="84.3" cy="184.9" r="25"/><path class="ld" d="M124 185L109.3 184.9"/><rect class="chip" x="153" y="172" width="174" height="26" rx="3"/><text class="nm" x="172" y="185">Mission select</text><circle class="pin" cx="140" cy="185" r="16"/><text class="num" x="140" y="185" style="font-size:20px">14</text></g><g><circle class="rg" cx="707.7" cy="32" r="25"/><path class="ld" d="M666 32L682.7 32"/><rect class="chip" x="495" y="19" width="142" height="26" rx="3"/><text class="nm" x="505" y="32">Full screen</text><circle class="pin" cx="650" cy="32" r="16"/><text class="num" x="650" y="32" style="font-size:20px">15</text></g><g><circle class="rg" cx="759.7" cy="32" r="25"/><path class="ld" d="M712.1 73.5L740.8 48.4"/><rect class="chip" x="534" y="71" width="153" height="26" rx="3"/><text class="nm" x="544" y="84">Report a bug</text><circle class="pin" cx="700" cy="84" r="16"/><text class="num" x="700" y="84" style="font-size:20px">16</text></g><g><circle class="rg" cx="811.7" cy="32" r="25"/><path class="ld" d="M811.9 72L811.8 57"/><rect class="chip" x="719" y="75" width="80" height="26" rx="3"/><text class="nm" x="729" y="88">Pause</text><circle class="pin" cx="812" cy="88" r="16"/><text class="num" x="812" y="88" style="font-size:20px">17</text></g></svg></div></div></div><div class="phone-n"><div class="half"><p class="cap">Left thumb</p><div class="scr"><img src="/assets/img/controls/phone.webp" width="1688" height="780" alt="" loading="lazy" decoding="async"><svg class="ov" viewBox="0 0 422 390" aria-hidden="true"><rect class="zone" x="24" y="6" width="392" height="378" rx="14"/><g><circle class="pin" cx="300" cy="262" r="17"/><text class="num" x="300" y="262" style="font-size:21.3px">1</text></g><g><circle class="rg" cx="38.3" cy="313.8" r="31"/><path class="ld" d="M85.5 343.1L64.7 330.1"/><circle class="pin" cx="100" cy="352" r="17"/><text class="num" x="100" y="352" style="font-size:21.3px">4</text></g><g><circle class="rg" cx="38.3" cy="255.8" r="25"/><path class="ld" d="M80.3 238.5L61.4 246.3"/><circle class="pin" cx="96" cy="232" r="17"/><text class="num" x="96" y="232" style="font-size:21.3px">10</text></g><g><circle class="rg" cx="32.3" cy="132.9" r="25"/><path class="ld" d="M30.5 67L31.6 107.9"/><circle class="pin" cx="30" cy="50" r="17"/><text class="num" x="30" y="50" style="font-size:21.3px">11</text></g><g><circle class="rg" cx="84.3" cy="132.9" r="25"/><path class="ld" d="M102.1 99L95.9 110.8"/><circle class="pin" cx="110" cy="84" r="17"/><text class="num" x="110" y="84" style="font-size:21.3px">12</text></g><g><circle class="rg" cx="136.3" cy="132.9" r="25"/><path class="ld" d="M179 133L161.3 132.9"/><circle class="pin" cx="196" cy="133" r="17"/><text class="num" x="196" y="133" style="font-size:21.3px">13</text></g><g><circle class="rg" cx="84.3" cy="184.9" r="25"/><path class="ld" d="M123 185L109.3 184.9"/><circle class="pin" cx="140" cy="185" r="17"/><text class="num" x="140" y="185" style="font-size:21.3px">14</text></g></svg></div></div><div class="half"><p class="cap">Right thumb</p><div class="scr"><img src="/assets/img/controls/phone.webp" width="1688" height="780" alt="" loading="lazy" decoding="async"><svg class="ov" viewBox="422 0 422 390" aria-hidden="true"><rect class="zone" x="428" y="6" width="410" height="378" rx="14"/><g><circle class="pin" cx="470" cy="110" r="17"/><text class="num" x="470" y="110" style="font-size:21.3px">2</text></g><g><circle class="rg" cx="759.2" cy="266.5" r="41"/><path class="ld" d="M811.7 325.3L786.5 297.1"/><circle class="pin" cx="823" cy="338" r="17"/><text class="num" x="823" y="338" style="font-size:21.3px">3</text></g><g><circle class="rg" cx="733.2" cy="186.6" r="25"/><path class="ld" d="M702.5 147.4L717.8 166.9"/><circle class="pin" cx="692" cy="134" r="17"/><text class="num" x="692" y="134" style="font-size:21.3px">5</text></g><g><circle class="rg" cx="785.2" cy="186.6" r="25"/><path class="ld" d="M799.5 151.7L794.7 163.5"/><circle class="pin" cx="806" cy="136" r="17"/><text class="num" x="806" y="136" style="font-size:21.3px">6</text></g><g><circle class="rg" cx="675.2" cy="266.5" r="25"/><path class="ld" d="M627 263.2L650.3 264.8"/><circle class="pin" cx="610" cy="262" r="17"/><text class="num" x="610" y="262" style="font-size:21.3px">7</text></g><g><circle class="rg" cx="691.2" cy="217.1" r="25"/><path class="ld" d="M651.9 202.1L667.8 208.2"/><circle class="pin" cx="636" cy="196" r="17"/><text class="num" x="636" y="196" style="font-size:21.3px">8</text></g><g><circle class="rg" cx="691.2" cy="315.9" r="25"/><path class="ld" d="M642.7 324.9L666.6 320.5"/><circle class="pin" cx="626" cy="328" r="17"/><text class="num" x="626" y="328" style="font-size:21.3px">9</text></g><g><circle class="rg" cx="707.7" cy="32" r="25"/><path class="ld" d="M667 32L682.7 32"/><circle class="pin" cx="650" cy="32" r="17"/><text class="num" x="650" y="32" style="font-size:21.3px">15</text></g><g><circle class="rg" cx="759.7" cy="32" r="25"/><path class="ld" d="M712.8 72.8L740.8 48.4"/><circle class="pin" cx="700" cy="84" r="17"/><text class="num" x="700" y="84" style="font-size:21.3px">16</text></g><g><circle class="rg" cx="811.7" cy="32" r="25"/><path class="ld" d="M811.9 71L811.8 57"/><circle class="pin" cx="812" cy="88" r="17"/><text class="num" x="812" y="88" style="font-size:21.3px">17</text></g></svg></div></div></div><figure class="tray"><div class="scr"><img src="/assets/img/controls/phone-tray.webp" width="408" height="216" alt="" loading="lazy" decoding="async"><svg class="ov" viewBox="0 0 204 108" aria-hidden="true"><circle class="pin" cx="14.3" cy="13.9" r="10"/><text class="num" x="14.3" y="13.9" style="font-size:12.5px">18</text><circle class="pin" cx="62.3" cy="13.9" r="10"/><text class="num" x="62.3" y="13.9" style="font-size:12.5px">19</text><circle class="pin" cx="110.3" cy="13.9" r="10"/><text class="num" x="110.3" y="13.9" style="font-size:12.5px">20</text><circle class="pin" cx="158.3" cy="13.9" r="10"/><text class="num" x="158.3" y="13.9" style="font-size:12.5px">21</text><circle class="pin" cx="14.3" cy="61.9" r="10"/><text class="num" x="14.3" y="61.9" style="font-size:12.5px">22</text><circle class="pin" cx="62.3" cy="61.9" r="10"/><text class="num" x="62.3" y="61.9" style="font-size:12.5px">23</text><circle class="pin" cx="110.3" cy="61.9" r="10"/><text class="num" x="110.3" y="61.9" style="font-size:12.5px">24</text></svg></div><p class="tc">Tap <b class="n">11</b> More, and this tray opens in place of the corner icons.</p><ul class="tl"><li><b class="n">18</b><b>Goals</b> Mission objectives: what you have to do.</li><li><b class="n">19</b><b>Gear</b> Open your inventory of gear and gadgets.</li><li><b class="n">20</b><b>Light</b> Flashlight on and off.</li><li><b class="n">21</b><b>Put away</b> Put the weapon away, hands free.</li><li><b class="n">22</b><b>Ammo</b> Next ammo type for this weapon.</li><li><b class="n">23</b><b>Zoom out</b> Straight back to normal view.</li><li><b class="n">24</b><b>Prev</b> Switch to the previous weapon.</li></ul></figure></figure>
  <dl class="card key">
    <div><dt><b class="n">1</b> Move</dt><dd>Left thumb: touch and drag anywhere on the left half. A stick appears under your thumb.</dd></div>
    <div><dt><b class="n">2</b> Look</dt><dd>Right thumb: drag on empty screen.</dd></div>
    <div><dt><b class="n">3</b> Fire</dt><dd>Fire: the big button, lower right. Hold it, and drag to aim.</dd></div>
    <div><dt><b class="n">4</b> Left fire</dt><dd>Fires too, so the right thumb can keep aiming.</dd></div>
    <div><dt><b class="n">5</b> Jump</dt><dd>Jump up onto ledges and over gaps.</dd></div>
    <div><dt><b class="n">6</b> Duck</dt><dd>Crouch. It stays down until you tap it again.</dd></div>
    <div><dt><b class="n">7</b> Reload</dt><dd>Reload the weapon in your hands.</dd></div>
    <div><dt><b class="n">8</b> Use</dt><dd>Use: open a door, pick something up, flip a switch.</dd></div>
    <div><dt><b class="n">9</b> Next weapon</dt><dd>Switch to the next weapon. The previous one is in the More tray.</dd></div>
    <div><dt><b class="n">10</b> Zoom</dt><dd>Scope zoom, with a scoped weapon: each tap closer, then back out.</dd></div>
    <div><dt><b class="n">11</b> More</dt><dd>Opens a tray of the less used actions, numbers 18 to 24.</dd></div>
    <div><dt><b class="n">12</b> Hint</dt><dd>Stuck? Shows where to go next. Tap again to close it.</dd></div>
    <div><dt><b class="n">13</b> Save</dt><dd>Quick save: keeps the game where you stand.</dd></div>
    <div><dt><b class="n">14</b> Mission select</dt><dd>Leave the level for the site’s mission list, saving first when it can. Tap twice within 3 seconds.</dd></div>
    <div><dt><b class="n">15</b> Full screen</dt><dd>Full screen, in one tap, where the browser allows it. On an iPhone, which has none for web pages, it shows how to add the game to the Home Screen and play from there.</dd></div>
    <div><dt><b class="n">16</b> Report a bug</dt><dd>Tell us about a bug or a problem; the report includes a screenshot.</dd></div>
    <div><dt><b class="n">17</b> Pause</dt><dd>Pause, and the game’s menu. In the menus, tap what you want. The pause card has a Controls button for this guide.</dd></div>
  </dl>
  <!--/controls:touch-->
  <p class="tip">Best held sideways: upright, the game asks you to turn the phone. The Full screen icon, top right, goes full screen in one tap. On an iPhone, which has no full screen for web pages, tap the Full screen icon in the game: it shows how to add the game to your Home Screen and play from there.</p>
  </div>
  <div class="group g-pad">
  <h3>With a controller</h3>
  <!--controls:pad-->
  <figure class="fig fig-pad"><figcaption class="figno">Fig. 2 <span>A game controller</span></figcaption><div class="pad-w"><svg viewBox="0 30 1280 530" role="img" aria-labelledby="pd-t"><title id="pd-t">A game controller seen from the front. Numbers 1 to 13 mark the two small buttons in the middle, the triggers and bumpers, the d-pad, both sticks and the four face buttons. Each number is explained in the list below.</title><g transform="translate(640 330)"><rect class="tg" x="-230" y="-178" width="90" height="34" rx="14" transform="rotate(-6 -185 -161)"/><rect class="tg" x="140" y="-178" width="90" height="34" rx="14" transform="rotate(6 185 -161)"/><path class="bd" d="M-140-118C-100-130 100-130 140-118C200-112 240-90 258-40C276 10 282 100 262 160C250 196 214 200 196 168C180 138 164 100 130 84L-130 84C-164 100-180 138-196 168C-214 200-250 196-262 160C-282 100-276 10-258-40C-240-90-200-112-140-118Z"/><path class="hl" d="M-130-106C-90-116 90-116 130-106"/><rect class="bm" x="-235" y="-140" width="110" height="28" rx="14" transform="rotate(-4 -180 -126)"/><rect class="bm" x="125" y="-140" width="110" height="28" rx="14" transform="rotate(4 180 -126)"/><path class="dp" d="M-165-62h30v33h33v30h-33v33h-30v-33h-33v-30h33z"/><circle class="wl" cx="-68" cy="38" r="40"/><circle class="cp" cx="-68" cy="38" r="27"/><circle class="cr" cx="-68" cy="38" r="15"/><circle class="wl" cx="68" cy="38" r="40"/><circle class="cp" cx="68" cy="38" r="27"/><circle class="cr" cx="68" cy="38" r="15"/><circle class="sm" cx="-38" cy="-36" r="10"/><circle class="sm" cx="38" cy="-36" r="10"/><circle class="fb" cx="150" cy="22" r="17"/><text class="gx" x="150" y="22">A</text><circle class="fb" cx="186" cy="-14" r="17"/><text class="gx" x="186" y="-14">B</text><circle class="fb" cx="114" cy="-14" r="17"/><text class="gx" x="114" y="-14">X</text><circle class="fb" cx="150" cy="-50" r="17"/><text class="gx" x="150" y="-50">Y</text></g><g><path class="ld" d="M602 78V284"/><circle class="dot" cx="602" cy="284" r="4.5"/><circle class="pin" cx="602" cy="62" r="15"/><text class="num" x="602" y="62" style="font-size:18.8px">1</text><text class="lb" text-anchor="end" x="578" y="54"><tspan class="a" x="578">Mission objectives</tspan><tspan class="b" x="578" dy="21">View / Create: hold for a hint</tspan></text></g><g><path class="ld" d="M678 78V284"/><circle class="dot" cx="678" cy="284" r="4.5"/><circle class="pin" cx="678" cy="62" r="15"/><text class="num" x="678" y="62" style="font-size:18.8px">2</text><text class="lb" text-anchor="start" x="702" y="54"><tspan class="a" x="702">Pause</tspan><tspan class="b" x="702" dy="21">Menu / Options: the game’s menu</tspan></text></g><g><path class="ld" d="M346 100L412 164"/><circle class="dot" cx="412" cy="164" r="4.5"/><circle class="pin" cx="330" cy="100" r="15"/><text class="num" x="330" y="100" style="font-size:18.8px">3</text><text class="lb" text-anchor="end" x="306" y="92"><tspan class="a" x="306">Scope zoom</tspan><tspan class="b" x="306" dy="21">LT / L2: with a scoped weapon</tspan><tspan class="b" x="306" dy="19">each tap closer, then back out</tspan></text></g><g><path class="ld" d="M346 190L408 204"/><circle class="dot" cx="408" cy="204" r="4.5"/><circle class="pin" cx="330" cy="190" r="15"/><text class="num" x="330" y="190" style="font-size:18.8px">4</text><text class="lb" text-anchor="end" x="306" y="182"><tspan class="a" x="306">Previous weapon</tspan><tspan class="b" x="306" dy="21">LB / L1: switch to the one before</tspan></text></g><g><path class="ld" d="M346 300L442 316"/><circle class="dot" cx="442" cy="316" r="4.5"/><circle class="pin" cx="330" cy="300" r="15"/><text class="num" x="330" y="300" style="font-size:18.8px">5</text><text class="lb" text-anchor="end" x="306" y="292"><tspan class="a" x="306">D-pad</tspan><tspan class="b" x="306" dy="21">four ways</tspan><tspan class="b" x="306" dy="19">up: next ammo</tspan><tspan class="b" x="306" dy="19">down: put the weapon away</tspan><tspan class="b" x="306" dy="19">left: flashlight</tspan><tspan class="b" x="306" dy="19">right: inventory</tspan></text></g><g><path class="ld" d="M346 452L532 368"/><circle class="dot" cx="532" cy="368" r="4.5"/><circle class="pin" cx="330" cy="452" r="15"/><text class="num" x="330" y="452" style="font-size:18.8px">6</text><text class="lb" text-anchor="end" x="306" y="444"><tspan class="a" x="306">Move</tspan><tspan class="b" x="306" dy="21">push to move</tspan><tspan class="b" x="306" dy="19">press in (L3): hold to walk</tspan></text></g><g><path class="ld" d="M934 100L868 164"/><circle class="dot" cx="868" cy="164" r="4.5"/><circle class="pin" cx="950" cy="100" r="15"/><text class="num" x="950" y="100" style="font-size:18.8px">7</text><text class="lb" text-anchor="start" x="974" y="92"><tspan class="a" x="974">Fire</tspan><tspan class="b" x="974" dy="21">RT / R2: hold to keep firing</tspan></text></g><g><path class="ld" d="M934 170L872 204"/><circle class="dot" cx="872" cy="204" r="4.5"/><circle class="pin" cx="950" cy="170" r="15"/><text class="num" x="950" y="170" style="font-size:18.8px">8</text><text class="lb" text-anchor="start" x="974" y="162"><tspan class="a" x="974">Next weapon</tspan><tspan class="b" x="974" dy="21">RB / R1: switch to the next one</tspan></text></g><g><path class="ld" d="M934 236H754V299"/><circle class="dot" cx="754" cy="299" r="4.5"/><circle class="pin" cx="950" cy="236" r="15"/><text class="num" x="950" y="236" style="font-size:18.8px">9</text><text class="lb" text-anchor="start" x="974" y="228"><tspan class="a" x="974">Reload</tspan><tspan class="b" x="974" dy="21">X / Square: reload your weapon</tspan></text></g><g><path class="ld" d="M934 282L807 280"/><circle class="dot" cx="807" cy="280" r="4.5"/><circle class="pin" cx="950" cy="282" r="15"/><text class="num" x="950" y="282" style="font-size:18.8px">10</text><text class="lb" text-anchor="start" x="974" y="274"><tspan class="a" x="974">Use</tspan><tspan class="b" x="974" dy="21">Y / Triangle: doors, switches, pick-ups</tspan></text></g><g><path class="ld" d="M934 328L843 316"/><circle class="dot" cx="843" cy="316" r="4.5"/><circle class="pin" cx="950" cy="328" r="15"/><text class="num" x="950" y="328" style="font-size:18.8px">11</text><text class="lb" text-anchor="start" x="974" y="320"><tspan class="a" x="974">Crouch</tspan><tspan class="b" x="974" dy="21">B / Circle: press again to stand</tspan></text></g><g><path class="ld" d="M934 374L807 352"/><circle class="dot" cx="807" cy="352" r="4.5"/><circle class="pin" cx="950" cy="374" r="15"/><text class="num" x="950" y="374" style="font-size:18.8px">12</text><text class="lb" text-anchor="start" x="974" y="366"><tspan class="a" x="974">Jump</tspan><tspan class="b" x="974" dy="21">A / Cross: up onto ledges, over gaps</tspan></text></g><g><path class="ld" d="M934 452L748 368"/><circle class="dot" cx="748" cy="368" r="4.5"/><circle class="pin" cx="950" cy="452" r="15"/><text class="num" x="950" y="452" style="font-size:18.8px">13</text><text class="lb" text-anchor="start" x="974" y="444"><tspan class="a" x="974">Look</tspan><tspan class="b" x="974" dy="21">push to look</tspan><tspan class="b" x="974" dy="19">press in (R3): Centre the view</tspan></text></g></svg></div><div class="pad-n"><svg viewBox="346 136 588 402" aria-hidden="true"><g transform="translate(640 330)"><rect class="tg" x="-230" y="-178" width="90" height="34" rx="14" transform="rotate(-6 -185 -161)"/><rect class="tg" x="140" y="-178" width="90" height="34" rx="14" transform="rotate(6 185 -161)"/><path class="bd" d="M-140-118C-100-130 100-130 140-118C200-112 240-90 258-40C276 10 282 100 262 160C250 196 214 200 196 168C180 138 164 100 130 84L-130 84C-164 100-180 138-196 168C-214 200-250 196-262 160C-282 100-276 10-258-40C-240-90-200-112-140-118Z"/><path class="hl" d="M-130-106C-90-116 90-116 130-106"/><rect class="bm" x="-235" y="-140" width="110" height="28" rx="14" transform="rotate(-4 -180 -126)"/><rect class="bm" x="125" y="-140" width="110" height="28" rx="14" transform="rotate(4 180 -126)"/><path class="dp" d="M-165-62h30v33h33v30h-33v33h-30v-33h-33v-30h33z"/><circle class="wl" cx="-68" cy="38" r="40"/><circle class="cp" cx="-68" cy="38" r="27"/><circle class="cr" cx="-68" cy="38" r="15"/><circle class="wl" cx="68" cy="38" r="40"/><circle class="cp" cx="68" cy="38" r="27"/><circle class="cr" cx="68" cy="38" r="15"/><circle class="sm" cx="-38" cy="-36" r="10"/><circle class="sm" cx="38" cy="-36" r="10"/><circle class="fb" cx="150" cy="22" r="17"/><text class="gx" x="150" y="22">A</text><circle class="fb" cx="186" cy="-14" r="17"/><text class="gx" x="186" y="-14">B</text><circle class="fb" cx="114" cy="-14" r="17"/><text class="gx" x="114" y="-14">X</text><circle class="fb" cx="150" cy="-50" r="17"/><text class="gx" x="150" y="-50">Y</text></g><circle class="pin" cx="602" cy="294" r="21"/><text class="num" x="602" y="294" style="font-size:26.3px">1</text><circle class="pin" cx="678" cy="294" r="21"/><text class="num" x="678" y="294" style="font-size:26.3px">2</text><circle class="pin" cx="435" cy="158" r="21"/><text class="num" x="435" y="158" style="font-size:26.3px">3</text><path class="ld" d="M423 204L443 204"/><circle class="pin" cx="402" cy="204" r="21"/><text class="num" x="402" y="204" style="font-size:26.3px">4</text><circle class="pin" cx="490" cy="316" r="21"/><text class="num" x="490" y="316" style="font-size:26.3px">5</text><circle class="pin" cx="572" cy="368" r="21"/><text class="num" x="572" y="368" style="font-size:26.3px">6</text><circle class="pin" cx="845" cy="158" r="21"/><text class="num" x="845" y="158" style="font-size:26.3px">7</text><path class="ld" d="M857 204L837 204"/><circle class="pin" cx="878" cy="204" r="21"/><text class="num" x="878" y="204" style="font-size:26.3px">8</text><path class="ld" d="M735.5 267.6L747.9 300.1"/><circle class="pin" cx="728" cy="248" r="21"/><text class="num" x="728" y="248" style="font-size:26.3px">9</text><path class="ld" d="M783.3 238.7L787.3 263.2"/><circle class="pin" cx="780" cy="218" r="21"/><text class="num" x="780" y="218" style="font-size:26.3px">10</text><path class="ld" d="M865 316L843 316"/><circle class="pin" cx="886" cy="316" r="21"/><text class="num" x="886" y="316" style="font-size:26.3px">11</text><path class="ld" d="M790 389L790 369"/><circle class="pin" cx="790" cy="410" r="21"/><text class="num" x="790" y="410" style="font-size:26.3px">12</text><circle class="pin" cx="708" cy="368" r="21"/><text class="num" x="708" y="368" style="font-size:26.3px">13</text></svg></div></figure>
  <dl class="card key">
    <div><dt><b class="n">1</b> Mission objectives</dt><dd><kbd class="xb">View</kbd> <kbd class="ps">Create</kbd> The small left button. Hold it for a hint.</dd></div>
    <div><dt><b class="n">2</b> Pause</dt><dd><kbd class="xb">Menu</kbd> <kbd class="ps">Options</kbd> The small right button: pause, and the game’s menu. In the menus the d-pad moves, <kbd class="xb">A</kbd> <kbd class="ps">Cross</kbd> picks, <kbd class="xb">B</kbd> <kbd class="ps">Circle</kbd> goes back. On the pause card, <kbd class="xb">Y</kbd> <kbd class="ps">Triangle</kbd> shows these controls.</dd></div>
    <div><dt><b class="n">3</b> Scope zoom</dt><dd><kbd class="xb">LT</kbd> <kbd class="ps">L2</kbd> Left trigger. Scope zoom, with a scoped weapon: each tap closer, then back out.</dd></div>
    <div><dt><b class="n">4</b> Previous weapon</dt><dd><kbd class="xb">LB</kbd> <kbd class="ps">L1</kbd> Left bumper. Switch to the previous weapon.</dd></div>
    <div><dt><b class="n">5</b> D-pad</dt><dd>Up: next ammo. Down: put the weapon away. Left: flashlight. Right: inventory.</dd></div>
    <div><dt><b class="n">6</b> Move</dt><dd>Left stick. Press it in (L3) and hold it to walk instead of run.</dd></div>
    <div><dt><b class="n">7</b> Fire</dt><dd><kbd class="xb">RT</kbd> <kbd class="ps">R2</kbd> Right trigger. Fire: hold to keep firing.</dd></div>
    <div><dt><b class="n">8</b> Next weapon</dt><dd><kbd class="xb">RB</kbd> <kbd class="ps">R1</kbd> Right bumper. Switch to the next weapon.</dd></div>
    <div><dt><b class="n">9</b> Reload</dt><dd><kbd class="xb">X</kbd> <kbd class="ps">Square</kbd> Reload the weapon in your hands.</dd></div>
    <div><dt><b class="n">10</b> Use</dt><dd><kbd class="xb">Y</kbd> <kbd class="ps">Triangle</kbd> Use: open a door, pick something up, flip a switch.</dd></div>
    <div><dt><b class="n">11</b> Crouch</dt><dd><kbd class="xb">B</kbd> <kbd class="ps">Circle</kbd> Crouch. Press again to stand.</dd></div>
    <div><dt><b class="n">12</b> Jump</dt><dd><kbd class="xb">A</kbd> <kbd class="ps">Cross</kbd> Jump up onto ledges and over gaps.</dd></div>
    <div><dt><b class="n">13</b> Look</dt><dd>Right stick. Press it in (R3): Centre the view.</dd></div>
  </dl>
  <!--/controls:pad-->
  <p class="tip">Plug in or pair a controller, then press a button. Xbox and PlayStation pads both work; every button is named both ways.</p>
  </div>
  </div>
</section>
</main>

<footer>
    <ul class="badges">
    <li class="b1">NO PLUG-INS<br>NEEDED</li>
    <li class="b2">BEST VIEWED IN<br>ANY BROWSER</li>
    <li class="b3">H.A.R.M.<br>FREE ZONE</li>
    <li class="b4">ORIGINAL<br>GAME FILES</li>
  </ul>
  <form class="upd" method="post" action="/api/updates/subscribe" novalidate>
    <label for="upd-2">Get an email when there is news</label>
    <div class="row"><input id="upd-2" name="email" aria-describedby="upd-2-msg" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"><button class="bevel" type="submit">Email me</button></div>
    <label class="hp" hidden>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
    <p class="fine">One email on a day with something new. Nothing else. Unsubscribe in one click.</p>
    <p class="msg" id="upd-2-msg" role="status" aria-live="polite"></p>
  </form>
  <p>An unofficial, non-commercial fan project. Not affiliated with or endorsed by Monolith Productions, Fox Interactive, Twentieth Century Fox or any current rights holder.</p>
  <p>No One Lives Forever © 2000–2001 Monolith Productions, Inc. The Operative, No One Lives Forever and their logos are trademarks of Twentieth Century Fox Film Corporation. All game art on this page is from the game itself.</p>
  <p>Accounts are optional. One keeps a username, a hash of the password, an email if you give one, and your saved games, nothing else; you can delete it from its window. If you ask for updates by email we keep that address (encrypted) until you leave the list, which takes one click in any of the emails. We count visits, and which missions are played, with Google Analytics, which sets cookies, and Cloudflare Web Analytics, which does not.</p>
  <p>Something wrong? <button class="linkish bug-open" type="button" id="bug-open">Report a problem</button><span class="kb"> (<kbd class="keys" data-key="B">Ctrl+Shift+B</kbd>, here or in the game)</span>. In the game, the report includes where you are and a screenshot.</p>
  <p>Last updated 18 November 2026. <a href="/whats-new/">What's new</a></p>
  <!-- lang:foot -->
  <nav class="langs" aria-label="Languages" onclick="var a=event.target.closest('a[lang]');if(a)try{localStorage.setItem('nolf.lang',a.lang)}catch(e){}"><a href="/" hreflang="en" lang="en" aria-current="page">English</a><a href="/de/" hreflang="de" lang="de">Deutsch</a><a href="/fr/" hreflang="fr" lang="fr">Français</a><a href="/es/" hreflang="es" lang="es">Español</a><a href="/it/" hreflang="it" lang="it">Italiano</a><a href="/ru/" hreflang="ru" lang="ru">Русский</a></nav>
  <!-- /lang:foot -->
  <p class="end"><a href="/making-of/">How this was made</a> <a href="/terms/">Terms</a> <a href="https://brightworkdigital.co">By Brightwork Digital</a> <a href="#top">Back to top</a></p>
</footer>
</div>
<aside aria-label="Chat"><a class="chat-bubble" href="/chat/" onclick="return event.metaKey||event.ctrlKey||event.shiftKey||!import('/assets/chat.js').then(m=>m.open(this),()=>location=this.href)"><i aria-hidden="true"></i>Chat</a></aside>
<audio id="music" preload="none"></audio>
<dialog class="player" id="juke" aria-labelledby="juke-h">
    <div class="jb"><div class="jb-body">
      <div class="jb-top"><span class="jb-name" id="juke-h">Select-O-Spy</span><span class="jb-coin" aria-hidden="true"></span><span class="jb-free" aria-hidden="true">FREE PLAY</span><button class="jb-min" type="button" data-min><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 11h12v3H2z"/></svg>Minimise</button></div>
      <div class="jb-glass"><div class="jb-lit">
        <p class="jb-side" id="side">Top picks</p>
        <div id="playlist" aria-label="Title strips" role="group">
        <!-- Top picks: the game's signature pieces, moved here from their sets (a strip lives in one place) -->
        <ol class="playlist" data-side="Top picks">
          <li><button class="strip" type="button" data-file="theme-menu" data-set="theme"><span class="code">A1</span><span class="txt"><span class="song">Main theme</span><span class="alt">menu</span></span></button></li>
          <li><button class="strip" type="button" data-file="theme-high" data-set="theme"><span class="code">A2</span><span class="txt"><span class="song">Main theme</span><span class="alt">full tilt</span></span></button></li>
          <li><button class="strip" type="button" data-file="badedum-orch" data-set="badedum"><span class="code">A3</span><span class="txt"><span class="song">Badedum</span><span class="alt">orchestra</span></span></button></li>
          <li><button class="strip" type="button" data-file="badguy-swing" data-set="badguy"><span class="code">A4</span><span class="txt"><span class="song">Bad Guy</span><span class="alt">swing</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-the-operative" data-set="lounge"><span class="code">A5</span><span class="txt"><span class="song">The Operative</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-elevator-of-love" data-set="lounge"><span class="code">A6</span><span class="txt"><span class="song">Elevator of Love</span><span class="alt">Becky Kneubuhl</span></span></button></li>
        </ol>
        <ol class="playlist" data-side="The game&rsquo;s score">
          <li><button class="strip" type="button" data-file="theme-slow" data-set="theme"><span class="code">B1</span><span class="txt"><span class="song">Main theme</span><span class="alt">slow</span></span></button></li>
          <li><button class="strip" type="button" data-file="theme-vibes" data-set="theme"><span class="code">B2</span><span class="txt"><span class="song">Main theme</span><span class="alt">vibes</span></span></button></li>
          <li><button class="strip" type="button" data-file="theme-sneak" data-set="theme"><span class="code">B3</span><span class="txt"><span class="song">Main theme</span><span class="alt">sneak</span></span></button></li>
          <li><button class="strip" type="button" data-file="orch-action" data-set="orch"><span class="code">B4</span><span class="txt"><span class="song">Orchestral</span><span class="alt">high action</span></span></button></li>
          <li><button class="strip" type="button" data-file="orch-adventure" data-set="orch"><span class="code">B5</span><span class="txt"><span class="song">Orchestral</span><span class="alt">adventure</span></span></button></li>
          <li><button class="strip" type="button" data-file="badguy-ambient" data-set="badguy"><span class="code">B6</span><span class="txt"><span class="song">Bad Guy</span><span class="alt">ambient</span></span></button></li>
          <li><button class="strip" type="button" data-file="badguy-faster" data-set="badguy"><span class="code">C1</span><span class="txt"><span class="song">Bad Guy</span><span class="alt">faster</span></span></button></li>
          <li><button class="strip" type="button" data-file="badguy-bop" data-set="badguy"><span class="code">C2</span><span class="txt"><span class="song">Bad Guy</span><span class="alt">bop</span></span></button></li>
          <li><button class="strip" type="button" data-file="badguy-crazed" data-set="badguy"><span class="code">C3</span><span class="txt"><span class="song">Bad Guy</span><span class="alt">crazed</span></span></button></li>
          <li><button class="strip" type="button" data-file="ambush-seven" data-set="ambush"><span class="code">C4</span><span class="txt"><span class="song">Ambush</span><span class="alt">Seven</span></span></button></li>
          <li><button class="strip" type="button" data-file="ambush-drive" data-set="ambush"><span class="code">C5</span><span class="txt"><span class="song">Ambush</span><span class="alt">drive</span></span></button></li>
          <li><button class="strip" type="button" data-file="ambush-train" data-set="ambush"><span class="code">C6</span><span class="txt"><span class="song">Ambush</span><span class="alt">train</span></span></button></li>
          <li><button class="strip" type="button" data-file="ambush-theremin" data-set="ambush"><span class="code">D1</span><span class="txt"><span class="song">Ambush</span><span class="alt">theremin</span></span></button></li>
          <li><button class="strip" type="button" data-file="ambush-sneak" data-set="ambush"><span class="code">D2</span><span class="txt"><span class="song">Ambush</span><span class="alt">sneak</span></span></button></li>
          <li><button class="strip" type="button" data-file="badedum-slow" data-set="badedum"><span class="code">D3</span><span class="txt"><span class="song">Badedum</span><span class="alt">slow</span></span></button></li>
          <li><button class="strip" type="button" data-file="badedum-vibes" data-set="badedum"><span class="code">D4</span><span class="txt"><span class="song">Badedum</span><span class="alt">vibes</span></span></button></li>
          <li><button class="strip" type="button" data-file="goty-routine" data-set="goty"><span class="code">D5</span><span class="txt"><span class="song">GOTY</span><span class="alt">routine</span></span></button></li>
          <li><button class="strip" type="button" data-file="goty-searching" data-set="goty"><span class="code">D6</span><span class="txt"><span class="song">GOTY</span><span class="alt">searching</span></span></button></li>
          <li><button class="strip" type="button" data-file="goty-aggressive" data-set="goty"><span class="code">E1</span><span class="txt"><span class="song">GOTY</span><span class="alt">aggressive</span></span></button></li>
          <li><button class="strip" type="button" data-file="goty-combat" data-set="goty"><span class="code">E2</span><span class="txt"><span class="song">GOTY</span><span class="alt">combat</span></span></button></li>
        </ol>
        <ol class="playlist" data-side="In the Lounge">
          <li><button class="strip" type="button" data-file="lounge-goodmans-surprise" data-set="lounge"><span class="code">F1</span><span class="txt"><span class="song">Goodman&rsquo;s Surprise</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-santas-workshop" data-set="lounge"><span class="code">F2</span><span class="txt"><span class="song">Santa&rsquo;s Workshop</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-beboppin" data-set="lounge"><span class="code">F3</span><span class="txt"><span class="song">Be-Boppin&rsquo; Shoo-Woppin&rsquo; Along</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-no-one-grooves" data-set="lounge"><span class="code">F4</span><span class="txt"><span class="song">No One Grooves Forever</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-suisse-chalet" data-set="lounge"><span class="code">F5</span><span class="txt"><span class="song">Suisse Chalet</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-unitys-spy" data-set="lounge"><span class="code">F6</span><span class="txt"><span class="song">UNITY&rsquo;s Spy</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-untitled" data-set="lounge"><span class="code">G1</span><span class="txt"><span class="song">Untitled</span><span class="alt">Becky Kneubuhl</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-el-dorado" data-set="lounge"><span class="code">G2</span><span class="txt"><span class="song">El Dorado</span><span class="alt">Archie Thompson</span></span></button></li>
          <li><button class="strip" type="button" data-file="lounge-void" data-set="lounge"><span class="code">G3</span><span class="txt"><span class="song">Void</span><span class="alt">Red Delicious</span></span></button></li>
        </ol>
        <ol class="playlist" data-side="PlayStation 2 disc">
          <li><button class="strip" type="button" data-file="ps2-01" data-set="ps2"><span class="code">H1</span><span class="txt"><span class="song">PS2 track 1</span><span class="alt">Missions 2, 5, 6, 8, 9</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-02" data-set="ps2"><span class="code">H2</span><span class="txt"><span class="song">PS2 track 2</span><span class="alt">Missions 1, 10</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-03" data-set="ps2"><span class="code">H3</span><span class="txt"><span class="song">PS2 track 3</span><span class="alt">Missions 3, 6, 7, 9, 15</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-04" data-set="ps2"><span class="code">H4</span><span class="txt"><span class="song">PS2 track 4</span><span class="alt">Missions 2, 5, 8, 9</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-05" data-set="ps2"><span class="code">H5</span><span class="txt"><span class="song">PS2 track 5</span><span class="alt">Missions 2, 8, 12</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-06" data-set="ps2"><span class="code">H6</span><span class="txt"><span class="song">PS2 track 6</span><span class="alt">Missions 7, 11</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-07" data-set="ps2"><span class="code">I1</span><span class="txt"><span class="song">PS2 track 7</span><span class="alt">Missions 2, 5, 6, 8</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-08" data-set="ps2"><span class="code">I2</span><span class="txt"><span class="song">PS2 track 8</span><span class="alt">Missions 2, 5, 6, 8, 9</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-09" data-set="ps2"><span class="code">I3</span><span class="txt"><span class="song">PS2 track 9</span><span class="alt">Missions 3, 14, 15</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-10" data-set="ps2"><span class="code">I4</span><span class="txt"><span class="song">PS2 track 10</span><span class="alt">Mission 4</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-11" data-set="ps2"><span class="code">I5</span><span class="txt"><span class="song">PS2 track 11</span><span class="alt">Mission 13</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-12" data-set="ps2"><span class="code">I6</span><span class="txt"><span class="song">PS2 track 12</span><span class="alt">Mission 4</span></span></button></li>
          <li><button class="strip" type="button" data-file="ps2-13" data-set="ps2"><span class="code">J1</span><span class="txt"><span class="song">PS2 track 13</span><span class="alt">Mission 1</span></span></button></li>
        </ol>
</div>
      </div></div>
      <div class="jb-mid">
        <div class="jb-deck" aria-hidden="true"><div class="jb-win"><div class="rec"></div><div class="arm"></div></div></div>
        <div class="jb-np">
          <div class="lcd"><span class="eq" aria-hidden="true"><b></b><b></b><b></b><b></b></span><span class="name trk" id="track">Main theme</span></div>
          <p class="jb-lamp" id="lamp"><i aria-hidden="true"></i><span>Select</span><span class="time clk" id="clock">0:00</span></p>
        </div>
      </div>
      <span class="sr" id="said" role="status"></span>
      <div class="jb-keys">
        <div class="letters" role="group" aria-label="Selection letter" id="letters"><button type="button" data-l="A">A</button><button type="button" data-l="B">B</button><button type="button" data-l="C">C</button><button type="button" data-l="D">D</button><button type="button" data-l="E">E</button><button type="button" data-l="F">F</button><button type="button" data-l="G">G</button><button type="button" data-l="H">H</button><button type="button" data-l="I">I</button><button type="button" data-l="J">J</button><button type="button" data-jump="ps2" aria-label="PS2: the PlayStation 2 disc">PS2</button></div>
        <div class="digits" role="group" aria-label="Selection number"><button type="button" data-n="1">1</button><button type="button" data-n="2">2</button><button type="button" data-n="3">3</button><button type="button" data-n="4">4</button><button type="button" data-n="5">5</button><button type="button" data-n="6">6</button></div>
      </div>
      <div class="jb-ctl">
        <button type="button" data-act="prev" aria-label="Previous track"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h2v12H2zM15 2v12L5 8z"/></svg></button>
        <button type="button" data-act="play" aria-label="Play the music" id="playpause"><svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2l11 6-11 6z"/></svg><svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg></button>
        <button type="button" data-act="next" aria-label="Next track"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 2h2v12h-2zM1 2v12l10-6z"/></svg></button>
        <button type="button" class="echo" data-act="echo" aria-pressed="true" title="Echo: the reverb the game&rsquo;s music engine adds. Off plays the same music without it.">Echo</button>
        <label class="jb-vol"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 6h3l4-3v10l-4-3H1zM10.5 5.5a3.5 3.5 0 010 5l-1-1a2 2 0 000-3zM12.5 3.5a6.5 6.5 0 010 9l-1-1a5 5 0 000-7z"/></svg><span class="sr">Volume</span><input id="vol" type="range" min="0" max="1" step="0.05" value="0.6"></label>
      </div>
      <div class="jb-grille" aria-hidden="true"></div>
      <p class="credit" id="credit">The game&rsquo;s own score, played by this port&rsquo;s music engine.</p>
    </div></div>
</dialog>
<dialog class="win" id="acct" aria-labelledby="acct-title">
  <div class="bar"><span id="acct-title">Your NOLF account</span><button type="button" data-close aria-label="Close">&times;</button></div>
  <div class="body" id="acct-out">
    <div class="tabs" role="tablist"><button type="button" role="tab" id="tab-in" aria-selected="true" aria-controls="acct-form">Sign in</button><button type="button" role="tab" id="tab-new" aria-selected="false" aria-controls="acct-form">New account</button></div>
    <form id="acct-form" role="tabpanel" novalidate>
      <label>Username<input type="text" name="name" autocomplete="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_.\-]{3,24}" spellcheck="false" autocapitalize="off"></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required minlength="8" maxlength="200"></label>
      <label class="new-only" hidden>Email <small>(optional)</small><input name="email" type="email" autocomplete="email" maxlength="254"></label>
      <label class="tick new-only" id="acct-upd" hidden><input type="checkbox" name="updates"> Email me game updates</label>
      <p class="fine new-only" hidden>Saves follow your account. Email is optional: for password resets, and updates if ticked. <a href="/terms/">Terms</a></p>
      <p class="msg" role="alert"></p>
      <div class="go"><button class="bevel" type="submit" id="acct-submit">Sign in</button></div>
      <button type="button" class="link in-only" id="forgot-open">Forgot your password?</button>
    </form>
    <form id="acct-forgot" hidden novalidate>
      <p class="fine">Enter the email on your account and we&rsquo;ll send a link to choose a new password. An account without an email can&rsquo;t be reset.</p>
      <label>Email<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
      <p class="msg" role="alert"></p>
      <div class="go"><button class="bevel" type="submit">Email me a link</button><button class="bevel quiet" type="button" id="forgot-back">Back to sign in</button></div>
    </form>
    <form id="acct-reset" hidden novalidate>
      <p class="fine">Choose a new password. You&rsquo;ll be signed in, and signed out everywhere else.</p>
      <label>New password<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
      <p class="msg" role="alert"></p>
      <div class="go"><button class="bevel" type="submit">Save password</button></div>
    </form>
  </div>
  <div class="body" id="acct-in" hidden>
    <p>Signed in as <b id="acct-name"></b>. Your saved games now follow you to any computer where you sign in.</p>
    <form id="acct-email" novalidate>
      <label>Email <small>(optional)</small><input name="email" type="email" autocomplete="email" maxlength="254"></label>
      <div class="go"><button class="bevel" type="submit">Save email</button><button class="bevel quiet" type="button" id="acct-logout">Sign out</button></div>
      <p class="msg" role="alert"></p>
    </form>
    <hr>
    <details>
      <summary>Delete this account</summary>
      <form id="acct-delete" novalidate>
        <p class="fine">This removes the account and the saves kept with it. The saves in this browser stay.</p>
        <input type="text" name="username" autocomplete="username" hidden>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <div class="go"><button class="bevel danger" type="submit">Delete account</button></div>
        <p class="msg" role="alert"></p>
      </form>
    </details>
  </div>
</dialog>
<dialog class="win" id="diff" aria-labelledby="diff-title">
  <div class="bar"><span id="diff-title">Difficulty</span><button type="button" data-close aria-label="Close">&times;</button></div>
  <div class="body">
    <p class="which" id="diff-which"></p>
    <ol>
      <li><button type="button" data-d="0"><b>Easy</b><span>You will take less damage when hit, and the AI will be far less accurate.</span></button></li>
      <li><button type="button" data-d="1"><b>Normal</b><span>You will take slightly more damage when hit, and the AI are more accurate.</span></button></li>
      <li><button type="button" data-d="2"><b>Hard</b><span>The AI will have average accuracy, and you will take damage easily.</span></button></li>
      <li><button type="button" data-d="3"><b>Superspy</b><span>The AI will be very accurate, and you will take a lot more damage.</span></button></li>
    </ol>
    <p class="fine">The level of difficulty may be changed at any time during the mission on the GAME OPTIONS screen.</p>
  </div>
</dialog>
<dialog class="viewer" id="viewer" aria-labelledby="viewer-h">
  <div class="top"><h2 class="count" id="viewer-h" aria-live="polite">Screenshots</h2><button class="x" type="button" data-close aria-label="Close">&times;</button></div>
  <div class="stage"></div>
  <button class="nav prev" type="button" aria-label="Previous picture">&#8592;</button>
  <button class="nav next" type="button" aria-label="Next picture">&#8594;</button>
  <p class="cap"></p>
</dialog>
<dialog class="win" id="bug" aria-labelledby="bug-title">
  <div class="bar"><span id="bug-title">Report a problem</span><button type="button" data-close aria-label="Close">&times;</button></div>
  <form class="body" id="bug-form" novalidate>
    <label>What went wrong?<textarea name="text" rows="5" maxlength="4000" required></textarea></label>
    <p class="fine">Sent with it: this page's address, your window size and your browser. <span class="kb">To report something in the game, press the same keys while playing: that report also carries the level, your position and a screenshot.</span></p>
    <p class="msg" role="alert"></p>
    <div class="go"><button class="bevel" type="submit">Send report</button></div>
  </form>
</dialog>
<!-- Music and the TV. The jukebox plays the game's own score (rendered by this port's music engine). It starts on load where the browser allows sound, else on
     the visitor's first click or key; a visitor who stopped it is not played at again. The TV's sound fades the music out (and back): one sound at a time.
     The 24 tracks the engine renders (not the lounge songs and the PS2 disc, which are recordings) also come without its reverb: <id>-dry (the Echo button,
     on unless the visitor turned it off). Out of the script so its code stays inside the landing page's script bar (C3). -->
<script>
(() => {
  // The strips (letter and number, six to a letter) are in the markup; this reads them.
  const $ = (q) => document.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], a = $('#music'), v = $('#reel'), pl = $('.player'), mini = $('.mini'), both = [pl, mini];
  const TRACKS = $$('.strip').map((b) => { const c = b.querySelector('.code').textContent, g = (q) => b.querySelector(q).textContent; return { b, c, id: b.dataset.file, set: b.dataset.set, title: g('.song'), sub: g('.alt'), side: b.closest('ol').dataset.side, slot: (c.charCodeAt(0) - 65) * 6 + +c[1] - 1 }; });
  const pg = (x) => x.slot / 6 >> 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = () => matchMedia('(hover: none) and (pointer: coarse)').matches, small = () => matchMedia('(max-width: 700px)').matches;
  const fixedVol = (a.volume = 0.5, a.volume !== 0.5);      // iOS: volume is read-only (the device's buttons set it), so there are no fades and no slider
  let note = '';
  const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, put = (k, x) => { try { localStorage.setItem(k, x); } catch {} };
  let i = Math.max(0, TRACKS.findIndex((t) => t.id === get('nolf-track', ''))), want = false, page = pg(TRACKS[i]), pending = -1, vol = Math.min(1, Math.max(0, +get('nolf-volume', 0.6) || 0));
  const fade = (el, to, ms, done) => {      // one fade per element: a newer one replaces it (where volume cannot be set: none)
    if (fixedVol) return done?.();
    const id = el.fading = (el.fading || 0) + 1, from = el.volume, t0 = performance.now();
    const step = (t) => { if (id !== el.fading) return; const k = Math.min(1, (t - t0) / ms); el.volume = from + (to - from) * k; k < 1 ? requestAnimationFrame(step) : done?.(); };
    requestAnimationFrame(step);
  };
  const credit = $('#credit').textContent, L = (n) => String.fromCharCode(65 + n), line = (t) => `${t.c} ${t.title}, ${t.sub}`;
  const show = () => {
    const t = TRACKS[i], on = !a.paused, pick = note || (pending >= 0 ? `${L(pending)}: pick a number` : '');
    $$('.trk').forEach((e) => (e.textContent = line(t))); $('#said').textContent = pick || line(t);
    both.forEach((e) => e.classList.toggle('on', on));
    $$('[data-act="play"]').forEach((b) => b.setAttribute('aria-label', on ? 'Pause the music' : 'Play the music'));
    TRACKS.forEach((x, k) => { x.b.parentNode.hidden = pg(x) !== page; x.b.setAttribute('aria-current', String(k === i)); });
    $$('.playlist').forEach((o) => { o.hidden = !$$('li', o).some((li) => !li.hidden); });
    $$('[data-act="echo"]').forEach((b) => { b.hidden = !dry(t); b.setAttribute('aria-pressed', String(echo)); });
    $('#side').textContent = `${TRACKS.find((x) => pg(x) === page).side} \u00B7 ${L(page)}`;
    $$('#letters button[data-l]').forEach((b) => { b.hidden = !TRACKS.some((x) => x.c[0] === b.dataset.l); b.setAttribute('aria-pressed', String(b.dataset.l === L(pending))); b.classList.toggle('page', b.dataset.l === L(page)); });
    $('#lamp').classList.toggle('lit', pending >= 0 || on || !!note);
    $('#lamp span').textContent = pick || (on ? 'Now playing' : 'Select');
    $('#credit').textContent = t.set === 'lounge' ? `From the bonus disc In the Lounge: \u201C${t.title}\u201D, ${t.sub}.` : t.set === 'ps2' ? 'Music from the PlayStation 2 version of the game, played as it is on the disc.' : credit;
  };
  const ext = a.canPlayType('audio/mp4; codecs="mp4a.40.2"') ? 'm4a' : 'webm';      // AAC where it plays (Safari), Opus elsewhere
  let echo = get('nolf-echo', 'on') !== 'off';
  const dry = (t) => t.set !== 'lounge' && t.set !== 'ps2';
  const src = () => `/assets/audio/${TRACKS[i].id}${echo || !dry(TRACKS[i]) ? '' : '-dry'}.${ext}`;
  const load = (k) => { i = (k + TRACKS.length) % TRACKS.length; page = pg(TRACKS[i]); put('nolf-track', TRACKS[i].id); a.src = src(); };
  const play = () => { if (!a.src) load(i); if (soundOn()) tvSound(false); a.volume = vol; return a.play().then(() => { want = true; disarm(); }); };
  const stop = () => { a.pause(); want = false; };
  a.addEventListener('play', show); a.addEventListener('pause', show);
  a.addEventListener('ended', () => { load(i + 1); play().catch(() => {}); });
  a.addEventListener('timeupdate', () => { const t = a.currentTime | 0; $$('.clk').forEach((e) => (e.textContent = `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`)); });
  const choose = (k) => { pending = -1; load(k); play().catch(() => {}); put('nolf-music', 'on'); };
  // The jukebox is a dialog over the page: Minimise, Esc and a click outside close it and the music goes on; focus goes back to the button that opened it.
  let opener; $('.rc').firstChild.nodeValue = TRACKS.length;
  pl.addEventListener('close', () => opener?.focus());
  both.forEach((el) => el.addEventListener('click', (e) => {
    if (e.target === pl || e.target.closest('[data-min]')) return pl.close();
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act; note = '';
    if (act === 'open') { opener = b; return pl.showModal(); }
    if (b.dataset.file) choose(TRACKS.findIndex((x) => x.b === b));
    else if (b.dataset.l) pending = page = b.dataset.l.charCodeAt(0) - 65;      // the letter shows its page; the number is awaited
    else if (b.dataset.jump) pending = page = pg(TRACKS.find((x) => x.set === 'ps2'));      // PS2: jump to the PlayStation 2 disc
    else if (b.dataset.n) {
      const w = pending >= 0 ? pending : page, k = TRACKS.findIndex((x) => x.slot === w * 6 + +b.dataset.n - 1); pending = -1; if (k >= 0) choose(k); else note = `No record at ${L(w)}${b.dataset.n}`;
    }
    else if (act === 'echo') { echo = !echo; put('nolf-echo', echo ? 'on' : 'off'); if (a.src) { const at = a.currentTime, was = !a.paused; a.src = src(); a.addEventListener('loadedmetadata', () => { a.currentTime = at; }, { once: true }); if (was) a.play().catch(() => {}); } }
    else if (act === 'play') { if (a.paused) { play().catch(() => {}); put('nolf-music', 'on'); } else { stop(); put('nolf-music', 'off'); } }
    else if (act === 'next' || act === 'prev') { const was = !a.paused; pending = -1; load(i + (act === 'next' ? 1 : -1)); if (was) play().catch(() => {}); }
    show();
  }));
  $('#vol').value = vol; if (fixedVol) $('#vol').closest('label').hidden = true;
  $('#vol').addEventListener('input', (e) => { vol = +e.target.value; put('nolf-volume', vol); if (!soundOn()) { a.fading = (a.fading || 0) + 1; a.volume = vol; } });

  // Start on load if allowed, else on the first click or key anywhere (not one on the player or the TV, which decide for themselves).
  const first = (e) => { if (e.target.closest?.('.player, .mini, .tv')) return disarm(); play().catch(() => {}); };
  const arm = () => { addEventListener('pointerdown', first, true); addEventListener('keydown', first, true); };
  const disarm = () => { removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); };

  // The TV: Picture pauses the reel (and it never plays by itself when the visitor asked for less motion); Sound unmutes it.
  const soundOn = () => $('#sound').getAttribute('aria-pressed') === 'true';
  const picture = (on) => { $('#picture').setAttribute('aria-pressed', String(on)); if (on) v.play().catch(() => {}); else v.pause(); };
  let musicWas = false;
  const tvSound = (on) => {
    $('#sound').setAttribute('aria-pressed', String(on));
    if (on) {
      musicWas = !a.paused;
      if (musicWas) fade(a, 0, 1200, () => a.pause());
      v.muted = false; v.volume = 0; picture(true);
      fade(v, vol, 1200);      // the TV comes up over the same 1.2 s
    } else {
      v.muted = true;
      if (musicWas && want) { a.volume = 0; a.play().then(() => fade(a, vol, 1200)).catch(() => {}); }
      musicWas = false;
    }
  };
  $('#picture').addEventListener('click', () => picture(v.paused));
  $('#sound').addEventListener('click', () => { disarm(); tvSound(!soundOn()); });
  if (still || touch() || small()) $('#picture').setAttribute('aria-pressed', 'false');      // touch screens: no 30 MB reel unasked
  else addEventListener('load', () => { v.preload = 'auto'; v.play().catch(() => $('#picture').setAttribute('aria-pressed', 'false')); });
  // Off screen, the reel rests.
  new IntersectionObserver(([e]) => { if ($('#picture').getAttribute('aria-pressed') === 'true') e.isIntersecting ? v.play().catch(() => {}) : v.pause(); }).observe(v);
  if (!still && !touch() && get('nolf-music', 'on') !== 'off') { load(i); play().catch(arm); }
  show();
})();

// The masthead's menu button (narrow screens), and the height the dialogs may use while the on-screen keyboard is up.
(() => {
  const t = document.querySelector('.masthead .top'), m = document.getElementById('menu-btn'), set = (o) => { t.classList.toggle('open', o); m.setAttribute('aria-expanded', o); };
  m.onclick = () => set(!t.classList.contains('open'));
  t.onkeydown = (e) => { if (e.key === 'Escape' && t.classList.contains('open')) { set(false); m.focus(); } };
  t.querySelector('nav').onclick = (e) => { if (e.target.closest('a, button')) set(false); };
  new ResizeObserver(() => document.documentElement.style.setProperty('--head', document.querySelector('.masthead').offsetHeight + 'px')).observe(document.querySelector('.masthead'));
  if (matchMedia('(pointer: coarse)').matches) { const g = document.querySelector('.g-touch'); g.parentNode.prepend(g); }      // the card for this device first: in the markup order, so reading order is visual order
  const v = visualViewport; if (v) v.onresize = () => document.documentElement.style.setProperty('--vvh', v.height + 'px');
})();

// Progress and accounts. The game page records the last level played and the levels reached (localStorage nolf-progress); signed in, the account
// keeps them too (and the saves, which the game page syncs). Play becomes Continue for an agent who has played before.
(() => {
  const $ = (q, r = document) => r.querySelector(q), dlg = $('#acct');
  const local = () => { try { return JSON.parse(localStorage.getItem('nolf-progress')) || {}; } catch { return {}; } };
  const api = (p, o = {}) => fetch('/api/' + p, { ...o, headers: { 'X-Nolf': '1', ...(o.body ? { 'Content-Type': 'application/json' } : {}) }, credentials: 'same-origin' });
  const id = (w) => String(w || '').toUpperCase().replace(/^GOTY\//, '');
  const progress = (p) => {
    if (!p.last) return;
    const link = [...document.querySelectorAll('.parts a')].find((x) => id(new URL(x.href).searchParams.get('world')) === id(p.last));
    const play = $('.play');
    play.href = '/play/?continue=1'; $('span', play).textContent = 'Continue';
    const native = $('.native a.go'); if (native) native.href += '&continue=1';
    const again = $('.again');
    if (link) { again.textContent = link.getAttribute('aria-label'); again.hidden = false; }
    $('#newgame').hidden = false;
    const reached = new Set((p.reached || []).map(id));
    document.querySelectorAll('.parts a').forEach((x) => { if (reached.has(id(new URL(x.href).searchParams.get('world')))) x.classList.add('done'); });
  };
  progress(local());

  let me = null;
  const signedIn = (u) => {
    me = u;
    $('#acct-btn').textContent = u ? 'Agent ' + u.name : 'Sign in';
    $('.saved').textContent = u ? '\u2713 Saves follow your account' : 'Save to an account';
    $('#acct-out').hidden = !!u; $('#acct-in').hidden = !u;
    if (u) { window.nolfNoticesLoad?.(); $('#acct-name').textContent = u.name; $('#acct-email').elements.email.value = u.email || ''; $('#acct-delete').elements.username.value = u.name; }
  };
  if (/(^|;\s*)nolf_in=1/.test(document.cookie)) api('me').then((r) => (r.ok ? r.json() : null)).then((u) => {
    if (!u) return;
    signedIn(u);
    api('progress').then((r) => r.json()).then((p) => { const l = local(); progress((p.t || 0) > (l.t || 0) ? p : l); }).catch(() => {});
  }).catch(() => {});

  const open = () => { dlg.showModal(); $('input', dlg.querySelector('.body:not([hidden])'))?.focus(); };
  document.querySelectorAll('.acct-open').forEach((b) => b.addEventListener('click', open));
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });

  let mode = 'login';
  const form = $('#acct-form');
  const tab = (m) => {
    mode = m;
    $('#tab-in').setAttribute('aria-selected', String(m === 'login')); $('#tab-new').setAttribute('aria-selected', String(m === 'signup'));
    form.querySelectorAll('.new-only').forEach((e) => (e.hidden = m !== 'signup'));
    $('#forgot-open').hidden = m === 'signup';
    form.elements.password.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
    $('#acct-submit').textContent = m === 'signup' ? 'Create account' : 'Sign in';
    $('.msg', form).textContent = '';
  };
  $('#tab-in').addEventListener('click', () => tab('login')); $('#tab-new').addEventListener('click', () => tab('signup'));
  const subscribe = (email) => api('updates/subscribe', { method: 'POST', body: JSON.stringify({ email }) }).then((r) => r.status === 202, () => false).then((ok) => { $('#acct-email .msg').textContent = ok ? 'Check your inbox to confirm game updates.' : 'The updates sign-up did not work. Try again on the What\u2019s new page.'; });
  const send = async (f, p, body, method = 'POST') => {
    const msg = $('.msg', f); msg.textContent = '';
    const r = await api(p, { method, body: JSON.stringify(body) }).catch(() => null);
    if (!r) { msg.textContent = 'The network is down. Try again in a moment.'; return null; }
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { msg.textContent = j.error || 'That did not work. Try again.'; return null; }
    return j;
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const wantUpdates = mode === 'signup' && form.elements.updates.checked, email = form.elements.email.value.trim();
    if (wantUpdates && !email) { $('.msg', form).textContent = 'Add an email to get updates, or untick the box.'; form.elements.email.focus(); return; }
    const u = await send(form, mode, { name: form.elements.name.value.trim(), password: form.elements.password.value, email: mode === 'signup' ? form.elements.email.value.trim() : undefined });
    if (u) { window.nolfTrack?.(mode === 'signup' ? 'sign_up' : 'login', { method: 'password' }); form.reset(); signedIn(u); $('#acct-in p').focus?.(); if (wantUpdates) subscribe(email); }
  });
  // Forgot password: a link by email (POST /api/reset/request), which comes back as /?reset=<token> and opens the new-password form.
  const forgot = $('#acct-forgot'), resetForm = $('#acct-reset'), tabs = $('.tabs', dlg);
  const pane = (f) => { [form, forgot, resetForm].forEach((x) => (x.hidden = x !== f)); tabs.hidden = f !== form; $('.msg', f).textContent = ''; $('input', f).focus(); };
  $('#forgot-open').addEventListener('click', () => { forgot.elements.email.value = ''; forgot.querySelector('.sent')?.remove(); pane(forgot); });
  $('#forgot-back').addEventListener('click', () => pane(form));
  forgot.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await send(forgot, 'reset/request', { email: forgot.elements.email.value.trim() }))
      forgot.querySelector('label').insertAdjacentHTML('beforebegin', '<p class="sent">If that email is on an account, a link is on its way. It works for one hour.</p>');
  });
  const token = new URLSearchParams(location.search).get('reset');
  if (token) {
    history.replaceState(null, '', location.pathname);
    dlg.showModal(); pane(resetForm);
    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = await send(resetForm, 'reset', { token, password: resetForm.elements.password.value });
      if (u) { resetForm.reset(); pane(form); signedIn(u); }
    });
  }
  $('#acct-email').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target, u = await send(f, 'me', { email: f.elements.email.value.trim() }, 'PATCH'); if (u) { me = u; $('.msg', f).textContent = 'Saved.'; } });
  $('#acct-logout').addEventListener('click', async () => { await api('logout', { method: 'POST' }).catch(() => {}); location.reload(); });
  $('#acct-delete').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; if (await send(f, 'me', { password: f.elements.password.value }, 'DELETE')) location.reload(); });
})();

// Difficulty before a level: every link straight into a mission, part or interlude (/play/?world=...) asks first, with the game's own four levels and words
// (its New Game folder, FolderDifficulty.cpp), and opens the level with ?difficulty=0..3 (the game reads it, GameClientShell.cpp). The last choice is
// remembered and marked (a first visit focuses Normal, unmarked). Continue (a saved game keeps its own) and the game's main menu (it asks itself) go straight in; a new-tab click keeps the link as it is.
(() => {
  const d = document.getElementById('diff'), which = document.getElementById('diff-which');
  let href = null;
  const last = () => { try { const v = localStorage.getItem('nolf.difficulty'); return /^[0-3]$/.test(v || '') ? +v : null; } catch { return null; } };
  const name = (a) => {
    const w = new URL(a.href).searchParams.get('world') || '', part = +(/S(\d\d)$/i.exec(w)?.[1] || 1), li = a.closest('.mission');
    const t = /^T/i.test(w) ? li?.querySelector('.interlude a')?.textContent : li?.querySelector('h3')?.lastChild?.textContent;
    return t ? `${t}${part > 1 || /^M/i.test(w) ? `, part ${part}` : ''}` : 'The training';
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || u.pathname !== '/play/' || !u.searchParams.get('world')) return;
    e.preventDefault();
    href = u; which.textContent = name(a);
    const l = last();
    d.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('last', +b.dataset.d === l));
    d.showModal(); d.querySelector(`[data-d="${l ?? 1}"]`).focus();       // a first visit: Normal, the game's own default
  });
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-close]')) return d.close();
    const b = e.target.closest('[data-d]');
    if (!b || !href) return;
    const go = href; href = null; d.close();        // once: a second click while the page leaves does nothing
    try { localStorage.setItem('nolf.difficulty', b.dataset.d); } catch {}
    go.searchParams.set('difficulty', b.dataset.d);
    window.nolfTrack?.('difficulty_chosen', { difficulty: +b.dataset.d, level: go.searchParams.get('world') });
    location.href = go.pathname + go.search;
  });
})();

// Bug reports from anywhere: Cmd+Shift+B on a Mac (⌘⇧B), Ctrl+Shift+B elsewhere, or the footer's button. The game page has its own,
// which adds the level, the position and a screenshot. Reports go to the owner (POST /api/bugs; tools/bugs/pull.mjs reads them).
(() => {
  const mac = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '');      // Chrome says "macOS", Safari "MacIntel"
  document.querySelectorAll('kbd.keys').forEach((k) => (k.textContent = (mac ? '\u2318\u21E7' : 'Ctrl+Shift+') + k.dataset.key));
  if (mac) document.querySelectorAll('.not-mac').forEach((e) => e.remove());      // F11 belongs to macOS (it shows the desktop)
  const d = document.getElementById('bug'), f = document.getElementById('bug-form'), msg = f.querySelector('.msg');
  const open = () => { if (!d.open) { msg.textContent = ''; d.showModal(); f.elements.text.focus(); } };
  document.querySelectorAll('.bug-open').forEach((x) => x.addEventListener('click', open));
  addEventListener('keydown', (e) => { if ((mac ? e.metaKey : e.ctrlKey) && e.shiftKey && !e.altKey && e.code === 'KeyB') { e.preventDefault(); open(); } });
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = f.elements.text.value.trim();
    if (!text) { msg.textContent = 'Describe what went wrong first.'; return; }
    const context = { url: location.href, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, userAgent: navigator.userAgent, platform: navigator.userAgentData?.platform || navigator.platform, page: 'landing' };
    const r = await fetch('/api/bugs', { method: 'POST', headers: { 'X-Nolf': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ text, context }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { msg.textContent = j.error || 'The report did not go through. Try again in a moment.'; return; }
    window.nolfTrack?.('bug_report', { page: 'landing' });
    f.reset(); msg.textContent = '';
    f.querySelector('label').insertAdjacentHTML('beforebegin', `<p class="sent">Sent. Report #${j.id}. Thank you, agent.</p>`);
    setTimeout(() => { d.close(); f.querySelector('.sent')?.remove(); }, 1800);
  });
})();

// Back from the game (its Quit, or the Mission select button over it): /?from=M01S02 marks the mission that was played and puts the focus on that part.
(() => {
  const id = (w) => String(w || '').toUpperCase().replace(/^GOTY\//, '');
  const from = id(new URLSearchParams(location.search).get('from'));
  const link = from && [...document.querySelectorAll('.parts a')].find((a) => id(new URL(a.href).searchParams.get('world')) === from);
  if (!link) return;
  const card = link.closest('.mission');
  card.classList.add('back');
  card.insertAdjacentHTML('afterbegin', '<span class="here">Welcome back, agent.</span>');
  // After load, and without a fragment in the address: the browser's own scroll to a fragment at load takes the focus back.
  history.replaceState(null, '', location.pathname);
  addEventListener('load', () => requestAnimationFrame(() => { card.scrollIntoView({ block: 'center' }); link.focus({ preventScroll: true }); }));
})();
</script>
<script>
// The screenshot viewer: a click on a picture opens it full size in the page; arrows, the arrow keys or a swipe go through all nine, Esc or a click
// beside the picture closes it. Without this script the links still open each picture on its own.
(() => {
  const d = document.getElementById('viewer'), img = d.querySelector('.stage').appendChild(new Image()), cap = d.querySelector('.cap'), count = d.querySelector('.count');
  const items = [...document.querySelectorAll('#screens a')].map((a) => ({ a, src: a.href, alt: a.querySelector('img').alt, cap: (a.closest('figure')?.querySelector('figcaption') || a.parentElement.querySelector('span')).textContent }));
  let i = 0;
  const show = (n) => {
    i = (n + items.length) % items.length; const it = items[i];
    img.style.opacity = '0'; img.onload = () => (img.style.opacity = '1'); img.src = it.src; img.alt = it.alt; cap.textContent = it.cap; count.textContent = `Screenshot ${i + 1} of ${items.length}`;
    window.nolfTrack?.('screenshot_view', { picture: it.cap });
    for (const k of [i + 1, i - 1]) new Image().src = items[(k + items.length) % items.length].src;      // the neighbours load before they are asked for
  };
  items.forEach((it, n) => it.a.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); d.showModal(); show(n); d.querySelector('.next').focus(); }));
  d.querySelector('.prev').addEventListener('click', () => show(i - 1));
  d.querySelector('.next').addEventListener('click', () => show(i + 1));
  d.addEventListener('click', (e) => { if (e.target === d || e.target.classList.contains('stage') || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('keydown', (e) => { if (e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1); } });
  d.addEventListener('close', () => items[i].a.focus());
  let x0 = null;
  d.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && e.isPrimary) x0 = e.clientX; });
  d.addEventListener('pointerup', (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1)); });
})();
</script>
</body>
</html>
