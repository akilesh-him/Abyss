Game pictures go here as <game-id>.jpg (e.g. cl2doom.jpg). Fill it with: node tools/fetch-game-pictures.js

endis/ holds the covers published with https://gitlab.com/Hydra.Network/game-assets/endis-assets
(covers/ in that repository), copied there by node tools/import-endis.mjs <path-to-repo>.
Keys that point into endis/ keep the previous cl<game-id> name so games already
addressed by that id still resolve, and the catalog's own `cover` field names the
same file for the endis entry.
