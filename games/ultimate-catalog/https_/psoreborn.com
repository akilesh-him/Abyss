<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PSO Reborn</title>
<meta name="description" content="PSO Reborn has been taken offline. Thank you for sharing this adventure.">
<meta name="theme-color" content="#03060d">
<link rel="preload" href="/bg.webp" as="image" type="image/webp">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #03060d;
    --text: #eef3f8;
    --muted: #b7c3d0;
    --dim: #8e9bab;
    --accent: #5cc8ff;
    --accent-ink: #04121f;
    --line: rgba(184, 228, 245, 0.28);
  }
  * { box-sizing: border-box; margin: 0; }
  html, body { min-height: 100%; }
  body {
    min-height: 100vh;
    min-height: 100svh;
    background: var(--bg);
    color: var(--text);
    font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
    font-weight: 400;
    -webkit-font-smoothing: antialiased;
    display: flex;
    flex-direction: column;
    position: relative;
    overflow-x: hidden;
  }
  .bg, .shade { position: fixed; inset: 0; pointer-events: none; }
  .bg {
    top: 18vh;
    bottom: -18vh;
    background: url("/bg.webp") center bottom / cover no-repeat;
    filter: saturate(0.55) brightness(0.62);
  }
  .shade {
    background:
      linear-gradient(to bottom, rgba(3, 6, 13, 0.92) 0%, rgba(3, 6, 13, 0.72) 42%, rgba(3, 6, 13, 0.25) 72%, rgba(3, 6, 13, 0.55) 100%),
      radial-gradient(ellipse at 50% 35%, rgba(3, 6, 13, 0.5), transparent 70%);
  }
  header, main, footer { position: relative; }
  header { padding: 36px 60px 0; }
  .brand {
    font-size: 15px;
    letter-spacing: 0.55em;
    color: #b8e4f5;
    opacity: 0.85;
    font-weight: 400;
  }
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 72px 16px 48px;
  }
  .status {
    display: inline-flex;
    align-items: center;
    gap: 18px;
    font-size: 13px;
    letter-spacing: 0.35em;
    color: #cdd6df;
  }
  .status::before {
    content: "";
    width: 11px; height: 11px;
    border-radius: 50%;
    background: #8fa6b8;
  }
  h1 {
    margin-top: 44px;
    font-size: clamp(40px, 6.2vw, 92px);
    font-weight: 400;
    line-height: 1.1;
    letter-spacing: -0.01em;
    text-shadow: 0 0 28px rgba(150, 200, 235, 0.25);
  }
  .lead {
    margin-top: 44px;
    font-size: clamp(16px, 1.45vw, 21px);
    line-height: 1.75;
    color: var(--muted);
    max-width: 46em;
  }
  .lead span { display: block; }
  .updates {
    margin-top: 56px;
    font-size: 16px;
    color: var(--muted);
  }
  .actions {
    margin-top: 28px;
    display: flex;
    gap: 22px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-width: 260px;
    height: 64px;
    padding: 0 32px;
    border-radius: 6px;
    font-family: inherit;
    font-size: 19px;
    font-weight: 500;
    line-height: 1;
    text-decoration: none;
    transition: none;
  }
  .btn-primary { background: var(--accent); color: var(--accent-ink); min-width: 300px; }
  .btn-primary { box-shadow: 0 0 24px rgba(92, 200, 255, 0.35); }
  .btn-primary:hover { background: #82d6ff; }
  .btn-ghost { border: 1.5px solid rgba(238, 243, 248, 0.8); color: var(--text); background: rgba(3, 6, 13, 0.35); }
  .btn-ghost:hover { background: rgba(238, 243, 248, 0.08); }
  .btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .btn svg { width: 18px; height: 18px; }
  .thanks {
    margin-top: 48px;
    font-size: 16px;
    color: var(--dim);
  }
  .signature {
    margin-top: 10px;
    font-size: 16px;
    font-style: italic;
    color: var(--muted);
    letter-spacing: 0.04em;
  }
  .signature a { color: inherit; text-decoration: none; }
  .signature a:hover { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
  footer {
    margin: 0 60px;
    border-top: 1px solid var(--line);
    padding: 44px 16px 52px;
    text-align: center;
    font-size: 16px;
    letter-spacing: 0.08em;
    color: #c2ccd6;
  }
  @media (max-width: 640px) {
    header { padding: 24px 16px 0; text-align: center; }
    .brand { font-size: 13px; letter-spacing: 0.4em; padding-left: 0.4em; }
    main { padding-top: 56px; }
    .status { font-size: 12px; gap: 12px; }
    h1 { margin-top: 32px; }
    .lead { margin-top: 28px; }
    .lead span { display: inline; }
    .updates { margin-top: 36px; }
    .actions { flex-direction: column; align-items: stretch; width: 100%; max-width: 360px; gap: 14px; }
    .btn, .btn-primary { min-width: 0; height: 56px; font-size: 17px; }
    .thanks { margin-top: 36px; font-size: 15px; }
    footer { margin: 0 16px; padding: 32px 8px 40px; font-size: 14px; }
    .bg { top: 12vh; bottom: -12vh; background-size: auto 70vh; }
  }
</style>
</head>
<body>
  <div class="bg" aria-hidden="true"></div>
  <div class="shade" aria-hidden="true"></div>

  <header><div class="brand">PSO REBORN</div></header>

  <main>
    <p class="status">SERVERS OFFLINE</p>
    <h1>A short adventure.<br>A lasting memory.</h1>
    <p class="lead">
      <span>PSO Reborn has been taken offline following a DMCA notice from SEGA.</span>
      <span>Thank you for sharing this adventure with me.</span>
    </p>
    <p class="updates">For updates on what comes next, stay in touch.</p>
    <div class="actions">
      <a class="btn btn-primary" href="https://discord.gg/UqSvgWfYSK" target="_blank" rel="noopener noreferrer">Join our Discord</a>
      <a class="btn btn-ghost" href="https://x.com/Bottled_Captain" target="_blank" rel="noopener noreferrer">Follow me on X</a>
    </div>
    <p class="thanks">For a whole week, I felt like a kid again. Thank you, hunters.</p>
    <p class="signature"><a href="https://x.com/Bottled_Captain" target="_blank" rel="noopener noreferrer">&mdash; Gigalink</a></p>
  </main>

  <footer>See you on Ragol, or on some other unknown planet&hellip;</footer>
</body>
</html>
