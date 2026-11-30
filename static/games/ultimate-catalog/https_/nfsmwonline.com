<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>NFSMW Online - Play NFS Most Wanted Online, Free</title>
<meta name="description" content="Play Need for Speed: Most Wanted (2005) online for free in your browser, on PC or Android. Free roam Rockport with other players, race and outrun the cops.">
<link rel="canonical" href="https://nfsmwonline.com/">
<link rel="alternate" hreflang="en" href="https://nfsmwonline.com/">
<link rel="alternate" hreflang="es" href="https://nfsmwonline.com/es/">
<link rel="alternate" hreflang="pt-BR" href="https://nfsmwonline.com/pt-br/">
<link rel="alternate" hreflang="pt" href="https://nfsmwonline.com/pt-br/">
<link rel="alternate" hreflang="x-default" href="https://nfsmwonline.com/">
<link rel="icon" href="/favicon.ico?v=2" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/icon-32.png?v=2">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png?v=2">
<link rel="apple-touch-icon" href="/icon-180.png?v=2">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_US">
<meta property="og:locale:alternate" content="es_LA">
<meta property="og:locale:alternate" content="pt_BR">
<meta property="og:site_name" content="NFSMW Online">
<meta property="og:url" content="https://nfsmwonline.com/">
<meta property="og:title" content="NFSMW Online - Play NFS Most Wanted Online, Free">
<meta property="og:description" content="Need for Speed: Most Wanted in your browser, on PC and on Android - free roam and race with other players online.">
<meta property="og:image" content="https://nfsmwonline.com/site-img/race-1280.jpg">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="720">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0a0a0b">
<link rel="preload" as="image" href="/site-media/poster-hd-1280.webp" imagesrcset="/site-media/poster-hd-854.webp 854w, /site-media/poster-hd-1280.webp 1280w, /site-media/poster-hd-1920.webp 1920w" imagesizes="100vw" fetchpriority="high">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://nfsmwonline.com/#site",
      "name": "NFSMW Online",
      "alternateName": ["NFS MW Online", "nfsmwonline", "NFS Most Wanted Online"],
      "url": "https://nfsmwonline.com/"
    },
    {
      "@type": "VideoGame",
      "name": "NFSMW Online",
      "url": "https://nfsmwonline.com/",
      "description": "A fan-made online version of Need for Speed: Most Wanted (2005): free roam the city with other players, race them and outrun the police, in the browser, on PC and on Android.",
      "genre": ["Racing", "Open world"],
      "playMode": ["MultiPlayer", "SinglePlayer"],
      "gamePlatform": ["Web browser", "Windows", "Android"],
      "inLanguage": ["en", "es", "pt-BR"],
      "applicationCategory": "Game",
      "operatingSystem": "Windows, Android, any modern web browser",
      "image": "https://nfsmwonline.com/site-img/race-1280.jpg",
      "screenshot": [
        "https://nfsmwonline.com/site-img/city-1280.webp",
        "https://nfsmwonline.com/site-img/race-1280.webp",
        "https://nfsmwonline.com/site-img/cockpit-1280.webp"
      ],
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" },
      "sameAs": ["https://discord.gg/Y9cGhuvCFj", "https://www.patreon.com/NFSMWOnline"]
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        { "@type": "Question", "name": "Is NFSMW Online free?",
          "acceptedAnswer": { "@type": "Answer", "text": "Yes. Make a free account and play. Patreon support is optional and helps cover the server costs." } },
        { "@type": "Question", "name": "What do I need to play?",
          "acceptedAnswer": { "@type": "Answer", "text": "A modern browser on a computer or phone, or the PC or Android app. Keyboard, controller and, on phones, touch controls all work." } },
        { "@type": "Question", "name": "Can I play with my friends?",
          "acceptedAnswer": { "@type": "Answer", "text": "Yes. Everyone online drives in the same city. Start a race at any race marker and the players nearby get a message to join it." } },
        { "@type": "Question", "name": "Is my career saved?",
          "acceptedAnswer": { "@type": "Answer", "text": "Yes, on your account, so you can pick it up again on another device." } },
        { "@type": "Question", "name": "Is this an official EA game?",
          "acceptedAnswer": { "@type": "Answer", "text": "No. NFSMW Online is a fan-made project. It is not affiliated with, endorsed by or sponsored by Electronic Arts Inc." } }
      ]
    }
  ]
}
</script>
<style>
  :root { --bg: #0a0a0b; --panel: #131417; --line: #25272c; --fg: #ececec; --soft: #cfd1d5; --dim: #9ea1a8; --accent: #f0a020; }
  * { box-sizing: border-box; }
  html { background: var(--bg); color-scheme: dark; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
         -webkit-font-smoothing: antialiased; overflow-x: hidden; }
  a { color: var(--accent); }
  img, video { display: block; max-width: 100%; }

  /* the bar over the film */
  .bar { position: absolute; z-index: 3; top: 0; left: 0; right: 0; display: flex; align-items: center; justify-content: space-between;
         padding: max(14px, env(safe-area-inset-top)) 16px 14px; }
  .brand { color: var(--fg); text-decoration: none; font-weight: 700; letter-spacing: .04em; font-size: 15px; }
  .bar nav { display: flex; gap: 8px; }

  .btn { display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 0 26px; border-radius: 6px;
         font: 600 15px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: .01em; text-decoration: none; white-space: nowrap;
         color: var(--fg); background: rgba(10, 10, 11, .45); border: 1px solid rgba(255, 255, 255, .28); transition: background .15s, border-color .15s; }
  .btn:hover { border-color: rgba(255, 255, 255, .6); background: rgba(10, 10, 11, .6); }
  .btn.go { color: #121212; background: var(--accent); border-color: var(--accent); }
  .btn.go:hover { background: #ffb53d; border-color: #ffb53d; }
  .bar .btn { min-height: 36px; padding: 0 16px; font-size: 14px; }

  /* the film: its first picture at once, the film over it once it plays */
  .hero { position: relative; isolation: isolate; overflow: hidden; min-height: 100vh; min-height: 100svh; display: grid; place-items: center;
          padding: 96px 16px 88px; text-align: center; }
  .hero .poster, .hero .film { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; }
  .hero .film { opacity: 0; transition: opacity .9s ease; }
  .film-on .hero .film { opacity: 1; }
  .hero .scrim { position: absolute; inset: 0; z-index: -1;
                 background: radial-gradient(ellipse 70% 60% at 50% 52%, rgba(10, 10, 11, .42), rgba(10, 10, 11, .12) 100%),
                             linear-gradient(to bottom, rgba(10, 10, 11, .5) 0%, rgba(10, 10, 11, 0) 22%, rgba(10, 10, 11, 0) 72%, var(--bg) 100%); }
  .hero-in { width: 100%; max-width: 780px; }
  /* the game's own logo (the attract film's end card), white on clear; a soft shadow keeps it on the film's white moments */
  .hero .logo { width: min(600px, 86vw); height: auto; margin: 0 auto 26px; filter: drop-shadow(0 2px 14px rgba(0, 0, 0, .55)); }
  .eyebrow { margin: 0 0 14px; color: var(--accent); font-size: 12.5px; font-weight: 600; letter-spacing: .22em; text-transform: uppercase; }
  h1 { text-shadow: 0 2px 24px rgba(0, 0, 0, .45); margin: 0 0 16px; font-size: clamp(34px, 6.2vw, 66px); line-height: 1.04; font-weight: 800; letter-spacing: -.02em; text-wrap: balance; }
  .lede { text-shadow: 0 1px 12px rgba(0, 0, 0, .6); max-width: 600px; margin: 0 auto 30px; color: var(--soft); font-size: clamp(16px, 1.9vw, 19px); text-wrap: pretty; }
  .cta { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
  .down { position: absolute; left: 50%; bottom: 22px; width: 1px; height: 44px; background: linear-gradient(rgba(255, 255, 255, 0), rgba(255, 255, 255, .55)); }

  /* the rest, centred */
  .sec { padding: 80px 16px; }
  .sec + .sec { border-top: 1px solid var(--line); }
  .wrap { max-width: 1080px; margin: 0 auto; }
  .head { max-width: 640px; margin: 0 auto 40px; text-align: center; }
  .kicker { margin: 0 0 10px; color: var(--accent); font-size: 12px; font-weight: 600; letter-spacing: .22em; text-transform: uppercase; }
  h2 { margin: 0 0 10px; font-size: clamp(26px, 3.4vw, 38px); line-height: 1.12; letter-spacing: -.015em; text-wrap: balance; }
  .head p { margin: 0; color: var(--dim); }

  .cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
  .card { padding: 26px 22px; text-align: center; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; }
  .card h3 { margin: 0 0 8px; font-size: 17px; letter-spacing: -.005em; }
  .card p { margin: 0; color: var(--dim); font-size: 15px; }

  .steps { counter-reset: s; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 0; padding: 0; list-style: none; }
  .steps li { counter-increment: s; padding: 26px 22px; text-align: center; color: var(--dim); font-size: 15px;
              background: var(--panel); border: 1px solid var(--line); border-radius: 10px; }
  .steps li::before { content: counter(s, decimal-leading-zero); display: block; margin-bottom: 10px; color: var(--accent); font-weight: 700; letter-spacing: .1em; }
  .steps strong { display: block; margin-bottom: 4px; color: var(--fg); font-size: 17px; }

  .shots { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .shots img { width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); }

  .faq { max-width: 760px; margin: 0 auto; }
  .faq details { border-top: 1px solid var(--line); }
  .faq details:last-child { border-bottom: 1px solid var(--line); }
  .faq summary { display: flex; justify-content: space-between; gap: 16px; padding: 18px 2px; cursor: pointer; list-style: none; font-weight: 600; }
  .faq summary::-webkit-details-marker { display: none; }
  .faq summary::after { content: "+"; color: var(--dim); font-weight: 400; }
  .faq details[open] summary::after { content: "\2212"; }
  .faq p { margin: -6px 2px 18px; color: var(--dim); }

  /* the patch notes: the login page's "Recent updates", read left to right in the centred column */
  .notes-list { text-align: left; }
  .notes-list .note { padding: 0 2px 10px; }
  .notes-list h3 { margin: 10px 0 6px; color: var(--accent); font-size: 12px; font-weight: 600; letter-spacing: .18em; text-transform: uppercase; }
  .notes-list ul { margin: 0 0 12px; padding-left: 20px; color: var(--soft); font-size: 15px; }
  .notes-list li { margin: 6px 0; }
  .notes-list li::marker { color: var(--dim); }
  .notes-list .pics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 6px 0 14px; }
  .notes-list .pics img { width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); background: var(--panel); }
  .notes-more { margin: 22px 0 0; text-align: center; color: var(--dim); font-size: 14px; }

  .end { text-align: center; }
  .end .head { margin-bottom: 26px; }

  footer { padding: 30px 16px 40px; border-top: 1px solid var(--line); text-align: center; color: var(--dim); font-size: 13px; }
  footer nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 22px; margin-bottom: 12px; }
  footer nav a { color: var(--soft); text-decoration: none; }
  footer nav a:hover { color: var(--fg); }
  footer p { max-width: 640px; margin: 0 auto; }
  /* the page in another language: a plain link in the bar (only for a browser in that language), and all three in the footer */
  .bar .lang { color: var(--soft); font-size: 14px; text-decoration: none; padding: 0 6px; align-self: center; }
  .bar .lang:hover { color: var(--fg); }
  footer .langs { margin-bottom: 14px; gap: 6px 18px; }
  footer .langs a[aria-current] { color: var(--fg); }

  @media (max-width: 900px) {
    .cards, .steps, .shots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 600px) {
    .cards, .steps { grid-template-columns: minmax(0, 1fr); }
    .notes-list .pics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .shots { grid-template-columns: minmax(0, 1fr); }
    .sec { padding: 60px 16px; }
    .hero .logo { margin-bottom: 20px; }
    .cta .btn { flex: 1 1 100%; }
    .bar nav .btn:not(.go) { display: none; }
  }
  @media (prefers-reduced-motion: reduce) { .hero .film { display: none; } }
</style>
</head>
<body>
<header class="bar">
  <a class="brand" href="/">NFSMW Online</a>
  <nav>
    <a class="lang" hidden></a>
    <a class="btn" href="https://discord.gg/Y9cGhuvCFj" rel="noopener">Discord</a>
    <a class="btn go" href="/login">Log in</a>
  </nav>
</header>

<main>
  <section class="hero">
    <img class="poster" src="/site-media/poster-hd-1280.webp" srcset="/site-media/poster-hd-854.webp 854w, /site-media/poster-hd-1280.webp 1280w, /site-media/poster-hd-1920.webp 1920w" sizes="100vw"
         width="1920" height="1080" alt="" fetchpriority="high" decoding="async">
    <video class="film" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" disablepictureinpicture></video>
    <div class="scrim"></div>
    <div class="hero-in">
      <img class="logo" src="/site-img/logo-mw-1160.webp" srcset="/site-img/logo-mw-580.webp 580w, /site-img/logo-mw-1160.webp 1160w" sizes="min(600px, 86vw)"
           width="1160" height="226" alt="Need for Speed: Most Wanted" fetchpriority="high">
      <p class="eyebrow">Free &middot; Browser &middot; PC &middot; Android</p>
      <h1>Play Need for Speed: Most Wanted online</h1>
      <p class="lede">The 2005 classic, back online. Drive Rockport with other players: free roam the city, race each other and outrun the police.</p>
      <div class="cta">
        <a class="btn go" href="/login">Play free</a>
        <a class="btn" href="https://discord.gg/Y9cGhuvCFj" rel="noopener">Join the Discord</a>
      </div>
    </div>
    <span class="down" aria-hidden="true"></span>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="head">
        <p class="kicker">The game</p>
        <h2>Most Wanted, with everyone else on the road</h2>
        <p>The city, the cars and the cops you remember, with other players driving beside you.</p>
      </div>
      <div class="cards">
        <div class="card"><h3>Free roam together</h3><p>The whole city is online. See other players' cars with their names above them, and chat while you drive.</p></div>
        <div class="card"><h3>Race each other</h3><p>Start a race at any race marker. Players nearby get a message and have 30 seconds to join before it loads for everyone.</p></div>
        <div class="card"><h3>Outrun the police</h3><p>Rockport's cops are still on patrol. Build your heat, escape the pursuit and climb the Blacklist.</p></div>
        <div class="card"><h3>Your career, saved</h3><p>Your career lives on your account, so you can carry on from another device.</p></div>
        <div class="card"><h3>Two ways to play</h3><p>The Original Game runs Most Wanted as it was. Gen 1 is our rebuilt version with extra online modes.</p></div>
        <div class="card"><h3>Plays where you are</h3><p>Any modern browser, the Windows app or the Android app, with a keyboard, a controller or touch controls.</p></div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="head">
        <p class="kicker">Get started</p>
        <h2>On the road in three steps</h2>
      </div>
      <ol class="steps">
        <li><strong>Make a free account</strong>A name and a password are all it takes.</li>
        <li><strong>Pick a version</strong>The Original Game or Gen 1, from the launch page.</li>
        <li><strong>Drive</strong>The first start downloads the game once. After that it starts quickly.</li>
      </ol>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="head">
        <p class="kicker">Screenshots</p>
        <h2>Rockport, online</h2>
      </div>
      <div class="shots">
        <img src="/site-img/race-640.webp" srcset="/site-img/race-640.webp 640w, /site-img/race-1280.webp 1280w" sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 354px" width="1280" height="720" loading="lazy" decoding="async" alt="A Dodge Viper and a Porsche Carrera GT racing side by side">
        <img src="/site-img/cockpit-640.webp" srcset="/site-img/cockpit-640.webp 640w, /site-img/cockpit-1280.webp 1280w" sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 354px" width="1280" height="720" loading="lazy" decoding="async" alt="The in-car view during a circuit race">
        <img src="/site-img/garage-640.webp" srcset="/site-img/garage-640.webp 640w, /site-img/garage-1280.webp 1280w" sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 354px" width="1280" height="720" loading="lazy" decoding="async" alt="The BMW M3 GTR in the customization garage">
        <img src="/site-img/carlot-640.webp" srcset="/site-img/carlot-640.webp 640w, /site-img/carlot-1280.webp 1280w" sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 354px" width="1280" height="720" loading="lazy" decoding="async" alt="A Koenigsegg CCX at the car lot">
        <img src="/site-img/city-640.webp" srcset="/site-img/city-640.webp 640w, /site-img/city-1280.webp 1280w" sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 354px" width="1280" height="720" loading="lazy" decoding="async" alt="A Lexus IS300 in free roam with other players">
        <img src="/site-img/ranked-640.webp" srcset="/site-img/ranked-640.webp 640w, /site-img/ranked-1280.webp 1280w" sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 354px" width="1280" height="720" loading="lazy" decoding="async" alt="Watching a ranked race before joining the next one">
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="head">
        <p class="kicker">Questions</p>
        <h2>Before you start</h2>
      </div>
      <div class="faq">
        <details open><summary>Is NFSMW Online free?</summary><p>Yes. Make a free account and play. Supporting the project on <a href="https://www.patreon.com/NFSMWOnline" rel="noopener">Patreon</a> is optional and helps cover the server costs.</p></details>
        <details><summary>What do I need to play?</summary><p>A modern browser on a computer or phone, or the PC or Android app. Keyboard, controller and, on phones, touch controls all work.</p></details>
        <details><summary>Can I play with my friends?</summary><p>Yes. Everyone online drives in the same city. Start a race at any race marker and the players nearby get a message to join it.</p></details>
        <details><summary>Is my career saved?</summary><p>Yes, on your account, so you can pick it up again on another device.</p></details>
        <details><summary>Is this an official EA game?</summary><p>No. NFSMW Online is a fan-made project. It is not affiliated with, endorsed by or sponsored by Electronic Arts Inc.</p></details>
      </div>
    </div>
  </section>

  <section class="sec end">
    <div class="wrap">
      <div class="head">
        <h2>See you in Rockport</h2>
        <p>Make an account and you're on the road in a few minutes.</p>
      </div>
      <div class="cta">
        <a class="btn go" href="/login">Play free</a>
        <a class="btn" href="https://discord.gg/Y9cGhuvCFj" rel="noopener">Join the Discord</a>
      </div>
    </div>
  </section>

  <section class="sec" id="patch-notes">
    <div class="wrap">
      <div class="head">
        <p class="kicker">Updates</p>
        <h2>Patch notes</h2>
        <p>What changed lately, newest first.</p>
      </div>
      <div class="faq notes-list" aria-live="polite"></div>
      <p class="notes-more">Every update is posted in <a href="https://discord.gg/Y9cGhuvCFj" rel="noopener">#patch-notes on our Discord</a>.</p>
    </div>
  </section>
</main>

<footer>
  <nav class="langs" aria-label="Language">
    <a href="/" hreflang="en" lang="en" data-lang="en" aria-current="page">English</a>
    <a href="/es/" hreflang="es" lang="es" data-lang="es">Español</a>
    <a href="/pt-br/" hreflang="pt-BR" lang="pt-BR" data-lang="pt-BR">Português (Brasil)</a>
  </nav>
  <nav>
    <a href="/login">Log in</a>
    <a href="https://discord.gg/Y9cGhuvCFj" rel="noopener">Discord</a>
    <a href="https://www.patreon.com/NFSMWOnline" rel="noopener">Patreon</a>
  </nav>
  <p>NFSMW Online is a fan-made project. It is not affiliated with, endorsed by or sponsored by Electronic Arts Inc. Need for Speed and Need for Speed: Most Wanted are trademarks of Electronic Arts Inc.</p>
</footer>

<script>
/* The film behind the top of the page, in HD: loaded only once the page itself has, never with Data Saver, a 2G line or
   reduced motion. 1080p when the screen shows the film more than ~760 pixels tall (it's cropped to fill, so a phone held
   upright magnifies it most), 720p otherwise or on a 3G line. HEVC where the device plays it (iPhones, Macs, Chrome with
   the hardware), then VP9, then H.264. It starts on the poster's own frame, loops white flash to white smoke (the film's
   0.8-57.85 s), and stops while it's off screen or the tab is hidden. */
(function () {
  var v = document.querySelector('.hero .film');
  if (!v || !v.canPlayType) return;
  var c = navigator.connection || {};
  if ((window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || c.saveData || /2g/.test(c.effectiveType || '')) return;
  var seen = true;
  function go() { if (seen && !document.hidden) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } }
  function start() {
    var px = Math.max(innerHeight, innerWidth * 9 / 16) * Math.min(devicePixelRatio || 1, 2);
    var q = px > 760 && !/3g/.test(c.effectiveType || '') ? '1080' : '720';
    [['hevc.mp4', 'video/mp4; codecs="hvc1.1.6.L120.90"'], ['webm', 'video/webm; codecs="vp9"'], ['mp4', 'video/mp4; codecs="avc1.640029"']].forEach(function (s) {
      var e = document.createElement('source');
      e.src = '/site-media/attract-hd-' + q + '.' + s[0] + '?v=2';
      e.type = s[1];
      v.appendChild(e);
    });
    v.addEventListener('loadedmetadata', function () { try { v.currentTime = 7.8; } catch (e) {} }, { once: true });
    v.addEventListener('playing', function () { document.documentElement.classList.add('film-on'); }, { once: true });
    v.load();
    go();
    if ('IntersectionObserver' in window)
      new IntersectionObserver(function (es) { seen = es[0].isIntersecting; seen ? go() : v.pause(); }).observe(v);
    document.addEventListener('visibilitychange', function () { document.hidden ? v.pause() : go(); });
  }
  if (document.readyState === 'complete') setTimeout(start, 0);
  else addEventListener('load', function () { setTimeout(start, 0); });
})();

/* The patch notes at the bottom: /patch-notes.md is the site's updates.md (the login page's "Recent updates", written by
   patch-notes.sh after each post), read the way serve.py's updates_html reads it: "## 2026-10-23 18:34 - both" starts a
   post (a day's posts are one entry), "### New" a heading, "- ..." a line, "![](/nfs-update/notes/<stamp>/<n>.jpg)" a
   picture; Discord's ** dropped, {channel} as #channel. The latest 3 days, the newest open. Fetched once the section is
   near (most visitors never scroll that far); built from text only. Nothing came: the Discord line stays. */
(function () {
  var box = document.querySelector('#patch-notes .notes-list');
  if (!box || !window.fetch) return;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SHOT = /^!\[[^\]]*\]\((\/nfs-update\/notes\/\d{4}-\d\d-\d\d_\d{4}\/\d{1,2}\.jpg)\)$/;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function build(text) {
    var days = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      var m = /^## (\d{4})-(\d\d)-(\d\d)\b/.exec(line);
      if (m) {
        var key = m[1] + m[2] + m[3];
        if (!days.length || days[days.length - 1].key !== key) days.push({ key: key, y: +m[1], mo: +m[2], d: +m[3], rows: [] });
        return;
      }
      if (!days.length) return;
      var rows = days[days.length - 1].rows, p = SHOT.exec(line);
      if (p) { rows.push(['img', p[1]]); return; }
      var s = line.replace(/\*\*/g, '').replace(/\{([a-z0-9-]+)\}/g, '#$1');
      if (line.indexOf('### ') === 0) rows.push(['h', s.slice(4).trim()]);
      else if (line.indexOf('- ') === 0) rows.push(['li', s.slice(2).trim()]);
    });
    days = days.filter(function (d) { return d.rows.length; }).slice(0, 3);
    days.forEach(function (d, i) {
      var det = el('details'), body = el('div', 'note'), list = null, kind = null;
      if (i === 0) det.open = true;
      det.appendChild(el('summary', null, (MONTHS[d.mo - 1] || d.mo) + ' ' + d.d + ', ' + d.y));
      d.rows.forEach(function (r) {
        if (r[0] === 'h') { body.appendChild(el('h3', null, r[1])); kind = null; return; }
        if (r[0] !== kind) { kind = r[0]; list = el(kind === 'li' ? 'ul' : 'div', kind === 'li' ? null : 'pics'); body.appendChild(list); }
        if (kind === 'li') { list.appendChild(el('li', null, r[1])); return; }
        var a = el('a'), img = el('img');
        a.href = r[1]; a.target = '_blank'; a.rel = 'noopener';
        img.src = r[1]; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
        a.appendChild(img); list.appendChild(a);
      });
      det.appendChild(body);
      box.appendChild(det);
    });
  }
  var asked = false;
  function load() {
    if (asked) return;
    asked = true;
    fetch('/patch-notes.md', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(build).catch(function () {});
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '900px 0px' });
    io.observe(box);
  } else load();
})();

/* Languages: this page in English (/), Spanish (/es/) and Brazilian Portuguese (/pt-br/). A language picked here is kept the
   way the game's page and the account pages read it (localStorage and the cookie "nfsmw-lang": en, es-ES, es-419, pt-BR),
   so the game opens in it too. A browser in Spanish or Portuguese is offered its page in the bar - never moved there by
   itself, so search engines and shared links keep the page they asked for. */
(function () {
  var PAGES = { es: ['/es/', 'Español', 'es'], pt: ['/pt-br/', 'Português', 'pt-BR'] };
  function full(h) {
    var b = (navigator.language || '').toLowerCase();
    return h === 'es' ? (b === 'es-es' ? 'es-ES' : 'es-419') : h === 'pt-BR' ? 'pt-BR' : 'en';
  }
  function keep(v) {
    try { localStorage.setItem('nfsmw-lang', v); } catch (e) {}
    try { document.cookie = 'nfsmw-lang=' + v + '; path=/; max-age=31536000; samesite=lax; secure'; } catch (e) {}
  }
  [].forEach.call(document.querySelectorAll('a[data-lang]'), function (a) {
    a.addEventListener('click', function () { keep(full(a.getAttribute('data-lang'))); });
  });
  var link = document.querySelector('.bar .lang');
  if (!link) return;
  var own = '';
  try { own = localStorage.getItem('nfsmw-lang') || ''; } catch (e) {}
  var tag = (own || (navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase().slice(0, 2);
  var p = PAGES[tag];
  if (!p) return;
  link.href = p[0];
  link.textContent = p[1];
  link.lang = link.hreflang = p[2];
  link.setAttribute('data-lang', p[2] === 'es' ? 'es' : 'pt-BR');
  link.addEventListener('click', function () { keep(full(link.getAttribute('data-lang'))); });
  link.hidden = false;
})();
</script>
</body>
</html>
