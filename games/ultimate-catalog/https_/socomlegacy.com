<!doctype html>
<html lang="en" data-input="pointer" data-console>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#000e11" />
    <title>SOCOM II Legacy Launcher</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="SOCOM II" />
    <!-- The s2u design system, read in place from shared/ds (vite.config.ts aliases /src/ds/ there); its components.css
         carries the console launcher's cx-* layer. The page links nothing else of the viewer's (no styles.css, no startup.css). -->
    <!-- The page's own rules (the prototype's html / body / button / .cx-ico drawing), after the system's. -->
    <script type="module" crossorigin src="/assets/console-DtIbnugm.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/pageVersion-B6fiCpPR.js">
    <link rel="modulepreload" crossorigin href="/assets/pageStore-DMA3SiI3.js">
    <link rel="modulepreload" crossorigin href="/assets/launchGate-k6jNE5n7.js">
    <link rel="modulepreload" crossorigin href="/assets/rumble-Da_3GA1A.js">
    <link rel="modulepreload" crossorigin href="/assets/multiplayer-D2u6PNJS.js">
    <link rel="modulepreload" crossorigin href="/assets/readiness-DfN8HaeS.js">
    <link rel="modulepreload" crossorigin href="/assets/discStart-Bg0EfKv9.js">
    <link rel="modulepreload" crossorigin href="/assets/perfLine-LmTmlfkJ.js">
    <link rel="modulepreload" crossorigin href="/assets/customMaps-CLN7L-pl.js">
    <link rel="modulepreload" crossorigin href="/assets/app-Bt9A-dUG.js">
    <link rel="stylesheet" crossorigin href="/assets/pageVersion-C-GnomJ2.css">
    <link rel="stylesheet" crossorigin href="/assets/launchGate-DkOcUSms.css">
    <link rel="stylesheet" crossorigin href="/assets/discStart-BVHdFF8A.css">
    <link rel="stylesheet" crossorigin href="/assets/app-CVnNG8VK.css">
    <link rel="stylesheet" crossorigin href="/assets/console-Dd79MYWs.css">
  </head>
  <body>
    <!--
      The console launcher (the S2U Briefing design system's "Console launcher", slice 1): a 1920x1080 console stage in
      rem, scaled by the root font-size (src/console/fit.ts). Three regions -- the header, the stage, the legend -- then the
      overlay (dialogs and the launch screen), the toast and the live region, as the prototype has them. Every region is
      drawn from the state and patched in place (src/console/morph.ts). A browser adaptation with no original (OT.R28).
    -->
    <div class="cx-backdrop" id="backdrop" aria-hidden="true"><img alt="" /><i class="cx-roll"></i></div>
    <div class="cx-app">
      <header class="cx-header" id="header"></header>
      <main class="cx-stage" id="stage"></main>
      <footer class="cx-legend" id="legend"></footer>
    </div>
    <div id="overlay"></div>
    <div id="toast" role="status" aria-live="polite"></div>
    <p class="s2u-visually-hidden" id="live" aria-live="polite"></p>
  </body>
</html>
