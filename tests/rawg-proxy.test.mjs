import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSlipstreamServer } from '../src/server.mjs';

// /api/rawg keeps RAWG_API_KEY server-side, meters a 2,000-request monthly
// budget from a file, and serves repeat queries from a cache that costs
// nothing. /api/{freetogame,gamerpower,cheapshark} proxy the keyless public
// discovery APIs behind allowlisted routes so CORS never applies.
function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function scratchDir() {
  // Prefer the session's approved temp area, then the OS temp dir.
  return process.env.OPENCODE_TEMP || join(tmpdir(), 'opencode');
}

async function withScratch(fn) {
  await mkdir(scratchDir(), { recursive: true });
  const dir = await mkdtemp(join(scratchDir(), 'rawg-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function fakeUpstream(routes) {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(req.url);
    const handler = routes(req.url);
    if (!handler) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end('{"error":"nope"}');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(handler));
  });
  return { server, seen };
}

test('rawg proxy keeps the key server-side, caches repeats and meters the budget', async () => {
  // The upstream echoes only the path so a body containing the key would
  // have to come from the proxy itself.
  const upstream = fakeUpstream(url => ({ ok: true, path: url.split('?')[0] }));
  const upstreamPort = await listen(upstream.server);
  const site = createSlipstreamServer();
  const sitePort = await listen(site);
  const base = 'http://127.0.0.1:' + sitePort;
  const saved = {
    key: process.env.RAWG_API_KEY,
    api: process.env.RAWG_API_BASE,
    usage: process.env.RAWG_USAGE_FILE,
  };
  try {
  await withScratch(async dir => {
    process.env.RAWG_API_KEY = 'super-secret-key-do-not-leak';
    process.env.RAWG_API_BASE = 'http://127.0.0.1:' + upstreamPort;
    process.env.RAWG_USAGE_FILE = join(dir, 'usage.json');
    try {
      // Spend one request: forwarded upstream with the key appended, but the
      // key never appears in the body the browser receives.
      const first = await fetch(base + '/api/rawg/games?search=star');
      assert.equal(first.status, 200);
      assert.match(upstream.seen.at(-1), /^\/games\?search=star&key=super-secret-key-do-not-leak$/);
      assert.equal(first.headers.get('x-rawg-budget-left'), '1999');
      const body = await first.text();
      assert.ok(!body.includes('super-secret-key-do-not-leak'), 'key must not leak to the client');

      // Repeat query: served from cache, no second upstream call, no spend.
      const again = await fetch(base + '/api/rawg/games?search=star');
      assert.equal(again.status, 200);
      assert.equal(again.headers.get('x-rawg-budget-left'), '1999');
      assert.equal(upstream.seen.length, 1, 'cache hit must not reach RAWG');

      // Only GET and the two game routes are exposed.
      assert.equal((await fetch(base + '/api/rawg/games', { method: 'POST' })).status, 405);
      assert.equal((await fetch(base + '/api/rawg/accounts/me')).status, 404);

      // Missing key: refuses instead of forwarding keyless traffic.
      delete process.env.RAWG_API_KEY;
      const noKey = await fetch(base + '/api/rawg/games?search=other');
      assert.equal(noKey.status, 503);
      process.env.RAWG_API_KEY = 'super-secret-key-do-not-leak';

      // Budget spent: 429 with zero left, and the upstream is never dialed.
      const before = upstream.seen.length;
      await writeFile(process.env.RAWG_USAGE_FILE, JSON.stringify({
        month: new Date().toISOString().slice(0, 7),
        used: 2000,
      }));
      const exhausted = await fetch(base + '/api/rawg/games?search=third');
      assert.equal(exhausted.status, 429);
      assert.equal(exhausted.headers.get('x-rawg-budget-left'), '0');
      assert.equal(upstream.seen.length, before, 'exhausted budget must not reach RAWG');
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        const envName = { key: 'RAWG_API_KEY', api: 'RAWG_API_BASE', usage: 'RAWG_USAGE_FILE' }[name];
        if (value === undefined) delete process.env[envName];
        else process.env[envName] = value;
      }
    }
  });
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      const envName = { key: 'RAWG_API_KEY', api: 'RAWG_API_BASE', usage: 'RAWG_USAGE_FILE' }[name];
      if (value === undefined) delete process.env[envName];
      else process.env[envName] = value;
    }
    await new Promise(resolve => site.close(resolve));
    await new Promise(resolve => upstream.server.close(resolve));
  }
});

test('public game API proxies forward allowlisted routes and cache repeats', async () => {
  const upstream = fakeUpstream(url => ({ ok: true, url }));
  const upstreamPort = await listen(upstream.server);
  const site = createSlipstreamServer();
  const sitePort = await listen(site);
  const base = 'http://127.0.0.1:' + sitePort;
  const saved = {
    free: process.env.FREETOGAME_API_BASE,
    power: process.env.GAMERPOWER_API_BASE,
    shark: process.env.CHEAPSHARK_API_BASE,
  };
  process.env.FREETOGAME_API_BASE = 'http://127.0.0.1:' + upstreamPort;
  process.env.GAMERPOWER_API_BASE = 'http://127.0.0.1:' + upstreamPort;
  process.env.CHEAPSHARK_API_BASE = 'http://127.0.0.1:' + upstreamPort;
  try {
    // Each source maps onto its own upstream root with the query intact.
    const free = await fetch(base + '/api/freetogame/games?sort-by=relevance');
    assert.equal(free.status, 200);
    assert.equal(upstream.seen.at(-1), '/games?sort-by=relevance');

    const power = await fetch(base + '/api/gamerpower/giveaways?type=game&sort-by=date');
    assert.equal(power.status, 200);
    assert.equal(upstream.seen.at(-1), '/giveaways?type=game&sort-by=date');

    const shark = await fetch(base + '/api/cheapshark/deals?title=portal&upperPrice=10');
    assert.equal(shark.status, 200);
    assert.equal(upstream.seen.at(-1), '/deals?title=portal&upperPrice=10');

    // Repeats come from the cache instead of the upstream.
    const count = upstream.seen.length;
    assert.equal((await fetch(base + '/api/freetogame/games?sort-by=relevance')).status, 200);
    assert.equal(upstream.seen.length, count, 'cached response must not reach the upstream');

    // Only documented routes pass; anything else 404s before dialing out.
    assert.equal((await fetch(base + '/api/freetogame/admin')).status, 404);
    assert.equal((await fetch(base + '/api/gamerpower/internal')).status, 404);
    assert.equal((await fetch(base + '/api/cheapshark/deals', { method: 'POST' })).status, 405);
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      const envName = { free: 'FREETOGAME_API_BASE', power: 'GAMERPOWER_API_BASE', shark: 'CHEAPSHARK_API_BASE' }[name];
      if (value === undefined) delete process.env[envName];
      else process.env[envName] = value;
    }
    await new Promise(resolve => site.close(resolve));
    await new Promise(resolve => upstream.server.close(resolve));
  }
});
