#!/usr/bin/env node
// fetch-live-glue.mjs — replace the repo's staged WebClient.js with the one
// from the live engine package the wasm was downloaded from.
//
// The sync step only fills files that are missing, so the repo's older
// WebClient.js stays behind and the wasm refuses to boot against it. This
// grabs the matching file through the local /api gateway and writes it over
// out/webclient/WebClient.js.
//
//   node scripts/fetch-live-glue.mjs      (webport must be listening)
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.RH_PORT || 9989);

function get(p) {
  return new Promise((resolve, reject) => {
    https
      .get({ host: '127.0.0.1', port: PORT, path: p, rejectUnauthorized: false }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`${p} -> HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

const tok = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 5);
const hex = (s) => Buffer.from(String(s)).toString('hex');

const version = JSON.parse(
  await get(`/api/${tok('clientsettingscdn')}/?arg=${hex('/v2/client-version/WebClientApp')}`),
);
const upload = version.clientVersionUpload;
if (!upload) throw new Error('no clientVersionUpload in the client-version answer');

const url = `/webclient/${upload}-RobloxWebClient/WebClient.js`;
const js = await get(`/api/${tok('setup')}/?arg=${hex(url)}`);
const dest = path.join(ROOT, 'out', 'webclient', 'WebClient.js');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, js);
console.log(`[glue] ${upload} -> ${dest} (${(js.length / 1048576).toFixed(1)} MB)`);
