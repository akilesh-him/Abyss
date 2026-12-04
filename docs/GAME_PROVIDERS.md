# Game provider catalogs

The original UGS snapshot is retained. Additional verified entries are bundled in `shared/provider-catalog.json`, loaded from the same origin before live UGS refresh. This avoids external catalog failures removing games. IDs are stable provider/URL hashes. The default catalog deduplicates by normalized name/ID using provider priority.

| Provider | Imported entries | Source |
| --- | ---: | --- |
| 3kh0-lite | 68 | https://github.com/3kh0/3kh0-lite/blob/main/config/games.json |
| axiom | 29 | https://github.com/Onex558/uranium-source- |
| chicken-kings-vault | 565 | https://github.com/carbonicality/ChickenKingsVault/blob/main/games.json |
| classplay | 30 | https://github.com/x8rr/cherri/tree/main/stores/ucp-games |
| elite-gamez | 254 | https://github.com/1234chromebook1234-creator/ww/blob/main/games.json |
| endis | 488 | https://gitlab.com/Hydra.Network/game-assets/endis-assets |
| gn-math | 533 | https://raw.githubusercontent.com/gn-math/assets/main/zones.json |
| nebula-cdn | 2847 | https://github.com/GoatTech-42/NEBULA-CDN/blob/main/games.json |
| noahs-hub | 286 | https://github.com/Onex558/uranium-source-/blob/main/nth.js |
| seraph | 381 | https://github.com/DominumNetwork/dominum/blob/main/src/assets/libraries/seraph/games.json |
| ubg98 | 269 | https://ubg98.github.io/assets/games/games.json |
| gamearter | 44 | https://gamearter.com/ |
| idev-games | 6 | https://idev.games/embed/ |
| madkidgames | 28 | https://www.madkidgames.com/full/ |

Endis Assets is imported by `node tools/import-endis.mjs <path-to-endis-assets>`. Its pages are vendored under `static/games/endis/` and its covers under `static/game-pictures/endis/`, so both play and artwork come from the repo rather than from a remote host; each entry also records the GitLab raw URL as its canonical `file`. A title that another provider already carried was deleted there instead — its catalog entry, its downloaded file and its old cover — leaving Endis as the single copy. That is what moved the counts above, which is why they are lower than earlier revisions of this table. The 488 imports cover 488 of the 504 published books: the other 16 are second listings of titles already imported, and 37 games ship no cover artwork in the source repository, so they fall back to the two-letter tile.

GameArter, iDev.Games and MadKidGames publish no keyless JSON catalog (GameDistribution's API rejects requests without a publisher account), so their entries are bundled with a `direct` URL and play in the Games player without the game proxy. Every embed was fetched and checked for framing: GameArter and iDev.Games send no `X-Frame-Options`, MadKidGames sends `frame-ancestors *`. GameArter requires these records in `/ads.txt`, which is now served at the domain root.

FreeToGame is the exception: `https://www.freetogame.com/api/games` is keyless and CORS-enabled, so `games/games.js` fetches it at runtime and lists the results as external links beside the playable grid. A failed request only drops those links.

These are catalog entries, not a claim that every game was played. Relative assets resolve against the game source through an injected base element. The game proxy accepts only bundled destinations or valid UGS filenames, not arbitrary user URLs.

GN-Math uses the maintained gn-math catalogs because the supplied gn-mathfreebuisness repository was unavailable. Noah entries come from the supplied nth.js, not the unavailable Truffledaukak repository. Axiom includes verified game pages in the supplied uranium repository. The additional Axiom links name accounts rather than specific repositories and could not be resolved. Duckmath needs a complete loader URL. Supplied Cisco and Interstellar repositories were unavailable. No games are fabricated for unavailable sources.

For catalog updates, fetch the listed sources, map game names, launch URLs and optional covers, preserve stable IDs, and update counts together. Tests verify counts, uniqueness, offline loading and proxy destination restrictions.
