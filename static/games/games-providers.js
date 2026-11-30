// Game providers registered in the Slipstream catalog. ugs library is the
// existing maintained source so its copy wins on duplicate game ids. Providers
// are listed with their documented sources, catalogs load when reachable and
// fail gracefully otherwise.
window.UBG_GAME_PROVIDERS = [
  {
    id: 'endis',
    name: 'Endis Assets',
    source: 'https://gitlab.com/Hydra.Network/game-assets/endis-assets',
    catalog: null,
    base: 'https://gitlab.com/Hydra.Network/game-assets/endis-assets/-/raw/main/',
    path: 'html/',
    priority: -2,
  },
  {
    id: 'rubiks-games-api',
    name: 'Rubiks Head GamesAPI',
    source: 'https://github.com/Rubiks-Head/GamesAPI',
    catalog: 'https://raw.githubusercontent.com/Rubiks-Head/GamesAPI/main/games.json',
    base: 'https://cdn.jsdelivr.net/gh/Rubiks-Head/GamesAPI@main/',
    priority: -1,
  },
  {
    id: 'ugs',
    name: 'UGS Library',
    source: 'https://github.com/bubbls/ugs-singlefile',
    catalog:
      'https://data.jsdelivr.com/v1/packages/gh/bubbls/ugs-singlefile@main?structure=flat',
    base: 'https://cdn.jsdelivr.net/gh/bubbls/ugs-singlefile@main/UGS-Files/',
    path: 'UGS-Files/',
    pattern: /^cl[^/]+\.html$/,
    priority: 0,
  },
  {
    id: 'gn-math',
    name: 'GN-Math',
    source: 'gn-mathfreebuisness',
    catalog:
      'https://raw.githubusercontent.com/gn-mathfreebuisness/assets/main/zones.json',
    base:
      'https://raw.githubusercontent.com/gn-mathfreebuisness/assets/main/freebuisness/html/',
    covers:
      'https://raw.githubusercontent.com/gn-mathfreebuisness/assets/main/freebuisness/covers/',
    path: 'freebuisness/html',
    priority: 1,
  },
  {
    id: 'duckmath',
    name: 'Duckmath',
    source: 'Bitbucket script loader',
    catalog: null,
    base: null,
    priority: 2,
  },
  {
    id: 'axiom',
    name: 'Axiom',
    source:
      'https://github.com/Onex558/uranium-source- https://github.com/Mathisfunallfiles https://github.com/retro-games- https://github.com/Ultimate-games-stash-games-',
    catalog: null,
    base: null,
    priority: 3,
  },
  {
    id: 'noahs-hub',
    name: "Noah's Hub",
    source: 'https://github.com/Onex558/uranium-source-',
    catalog:
      'https://raw.githubusercontent.com/Truffledaukak/truffled/main/g.json',
    base: null,
    priority: 4,
  },
  {
    id: '3kh0-lite',
    name: '3kh0 Lite',
    source: 'https://github.com/3kh0/3kh0-lite',
    catalog:
      'https://raw.githubusercontent.com/3kh0/3kh0-lite/main/games.json',
    base: null,
    priority: 5,
  },
  {
    id: 'nebula-cdn',
    name: 'Nebula CDN',
    source: 'https://github.com/GoatTech-42/NEBULA-CDN',
    catalog: null,
    base: null,
    priority: 6,
  },
  {
    id: 'classplay',
    name: 'ClassPlay',
    source: 'https://github.com/x8rr/cherri',
    catalog: null,
    base: null,
    priority: 7,
  },
  {
    id: 'ubg98',
    name: 'UBG98',
    source: 'https://ubg98.github.io/',
    catalog: null,
    base: null,
    priority: 8,
  },
  {
    id: 'genizy-web-port',
    name: 'Genizy Web Port',
    source: 'https://github.com/genizy/web-port',
    catalog:
      'https://raw.githubusercontent.com/genizy/web-port/main/zones.json',
    base:
      'https://cdn.jsdelivr.net/gh/genizy/web-port@main/',
    priority: 9,
  },
  {
    id: 'bandit-undertale',
    name: 'Bandit Undertale',
    source: 'https://github.com/bandit968thegamer-ops/undertale',
    catalog:
      'https://raw.githubusercontent.com/bandit968thegamer-ops/undertale/main/g.json',
    base:
      'https://cdn.jsdelivr.net/gh/bandit968thegamer-ops/undertale@main/',
    priority: 10,
  },
  {
    id: 'mollomm1-test',
    name: 'Mollomm1 Test',
    source: 'https://github.com/Mollomm1/test',
    catalog:
      'https://raw.githubusercontent.com/Mollomm1/test/main/g.json',
    base:
      'https://raw.githubusercontent.com/Mollomm1/test/main/',
    priority: 11,
  },
  {
    id: 'smg-webport',
    name: 'SMG Web Port',
    source: 'https://github.com/T4ctica1YT/SMGwebport',
    catalog: null,
    base: 'https://raw.githubusercontent.com/T4ctica1YT/SMGwebport/main/',
    priority: 12,
  },
  {
    id: 'nawsif-html',
    name: 'NaWSif HTML',
    source: 'https://github.com/Nawsif/html',
    catalog:
      'https://raw.githubusercontent.com/Nawsif/html/main/g.json',
    base:
      'https://cdn.jsdelivr.net/gh/Nawsif/html@main/',
    priority: 13,
  },
  {
    id: 'cisco',
    name: 'Cisco',
    source: 'https://github.com/PeteZah-Games/PeteZahGamesUbg',
    catalog: null,
    base: null,
    priority: 9,
  },
  {
    id: 'useinterstellar',
    name: 'UseInterstellar',
    source: 'https://github.com/Interstellar-Assets/Interstellar-Assets',
    catalog: null,
    base: null,
    priority: 10,
  },
  {
    id: 'seraph',
    name: 'Seraph',
    source:
      'https://github.com/DominumNetwork/dominum https://github.com/a456pur/seraph',
    catalog: null,
    base: null,
    priority: 11,
  },
  {
    id: 'elite-gamez',
    name: 'Elite Gamez',
    source: 'https://github.com/1234chromebook1234-creator/ww',
    catalog: null,
    base: null,
    priority: 12,
  },
  {
    id: 'chicken-kings-vault',
    name: 'Chicken Kings Vault',
    source: 'https://github.com/carbonicality/ChickenKingsVault',
    catalog: null,
    base: null,
    priority: 13,
  },
  {
    id: 'wasmrip',
    name: 'wasm.rip',
    source: 'https://github.com/wasmdotrip',
    catalog: null,
    base: 'https://wasm.rip/files/',
    priority: 14,
  },
  {
    id: 'mollomm1',
    name: 'Mollomm1',
    source: 'https://github.com/Mollomm1/test',
    catalog: null,
    base: 'https://mollomm1.github.io/test/',
    priority: 15,
  },
  {
    id: 'nawsif',
    name: 'Nawsif',
    source: 'https://github.com/Nawsif/html',
    catalog: null,
    base: 'https://cdn.jsdelivr.net/gh/nawsif/host@main/ADOFAI/',
    priority: 16,
  },
  {
    id: 't4ctica1yt',
    name: 'T4ctica1YT',
    source: 'https://github.com/T4ctica1YT/SMGwebport',
    catalog: null,
    base: 'https://raw.githack.com/T4ctica1YT/SMGwebport/main/',
    priority: 17,
  },
  {
    id: 'ultimate-catalog',
    name: 'Ultimate Catalog',
    source: 'https://github.com/Carter54git/Ultimate-Catalog-Of-Web-Game-Ports',
    catalog: null,
    base: null,
    priority: 18,
  },
  // Embed networks bundled into shared/provider-catalog.json. None of them serves
  // a keyless JSON catalog, so their game pages are listed there and play
  // directly in the Games player instead of being fetched at runtime.
  {
    id: 'gamearter',
    name: 'GameArter',
    source: 'https://gamearter.com/',
    catalog: null,
    base: 'https://gamearter.com/game/',
    priority: 20,
  },
  {
    id: 'idev-games',
    name: 'iDev.Games',
    source: 'https://idev.games/',
    catalog: null,
    base: 'https://idev.games/embed/',
    priority: 21,
  },
  {
    id: 'madkidgames',
    name: 'MadKidGames',
    source: 'https://www.madkidgames.com/',
    catalog: null,
    base: 'https://www.madkidgames.com/full/',
    priority: 22,
  },
  // The one source here with a real keyless API: games.js pulls it live and
  // lists the results as external install links next to the playable grid.
  {
    id: 'freetogame',
    name: 'FreeToGame',
    source: 'https://www.freetogame.com/api-doc',
    catalog: 'https://www.freetogame.com/api/games',
    base: null,
    priority: 30,
  },
];
