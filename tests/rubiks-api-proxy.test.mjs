import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createSlipstreamServer } from '../src/server.mjs';

// The site passes the Rubiks-Head media APIs (MoviesAPI/MusicAPI/GamesAPI)
// through /api/<kind>/... because those services send no CORS headers and
// serve plain HTTP that an HTTPS page cannot embed. These tests run a fake
// upstream service and verify forwarding, body rewrites and error handling.
function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function get(base, path, headers = {}) {
  return fetch(base + path, { headers });
}

test('rubiks api proxy forwards paths, rewrites body links and pipes ranges', async () => {
  const seen = [];
  let origin = '';
  const upstream = http.createServer((req, res) => {
    seen.push({ url: req.url, range: req.headers.range || null });
    origin = 'http://127.0.0.1:' + upstream.address().port;
    if (req.url.startsWith('/v1/search/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        titles: [{ id: 'tt0133093', name: 'The Matrix', poster: origin + '/v1/img/bmFwcw', meta_url: '/v1/meta/movie/tt0133093' }],
        next: '/v1/search/?q=matrix&pg=2',
      }));
      return;
    }
    if (req.url === '/v1/game/uuid-1/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><base href="' + origin + '/v1/game/uuid-1/"><script src="/v1/img/shim.js"></script></head><body>game</body></html>');
      return;
    }
    if (req.url === '/v1/audio/tok/file.mp3') {
      const body = Buffer.from('0123456789');
      if (req.headers.range === 'bytes=0-3') {
        res.writeHead(206, { 'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-3/10', 'Content-Length': '4' });
        res.end(body.subarray(0, 4));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': String(body.length) });
      res.end(body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end('{"error":"not found"}');
  });
  const upstreamPort = await listen(upstream);
  const site = createSlipstreamServer();
  const sitePort = await listen(site);
  const base = 'http://127.0.0.1:' + sitePort;
  const saved = { movies: process.env.MOVIES_API_BASE, games: process.env.GAMES_API_BASE, music: process.env.MUSIC_API_BASE };
  process.env.MOVIES_API_BASE = 'http://127.0.0.1:' + upstreamPort;
  process.env.GAMES_API_BASE = 'http://127.0.0.1:' + upstreamPort;
  process.env.MUSIC_API_BASE = 'http://127.0.0.1:' + upstreamPort;
  try {
    // Path mapping: /api/moviesapi/... reaches the service as /v1/..., and
    // both absolute and relative /v1/ links in JSON point back at the proxy.
    const search = await get(base, '/api/moviesapi/search/?q=matrix');
    assert.equal(search.status, 200);
    assert.equal(seen.at(-1).url, '/v1/search/?q=matrix');
    const body = await search.text();
    assert.ok(!body.includes(upstreamPort), 'upstream origin must not leak to the browser');
    assert.ok(body.includes('/api/moviesapi/img/bmFwcw'), 'absolute /v1/img link rewritten');
    assert.ok(body.includes('"/api/moviesapi/meta/movie/tt0133093"'), 'relative /v1/meta link rewritten');
    assert.ok(body.includes('/api/moviesapi/search/?q=matrix&pg=2'), 'pagination link rewritten');

    // HTML: game pages are served with their <base> and script paths on the
    // proxy so the iframe's subresources stay same-origin.
    const game = await get(base, '/api/gamesapi/game/uuid-1/index.html');
    assert.equal(game.status, 200);
    const html = await game.text();
    assert.ok(html.includes('<base href="/api/gamesapi/game/uuid-1/">'), 'base rewritten onto proxy');
    assert.ok(html.includes('src="/api/gamesapi/img/shim.js"'), 'script src rewritten onto proxy');

    // Range requests are forwarded for media seeking.
    const ranged = await get(base, '/api/musicapi/audio/tok/file.mp3', { Range: 'bytes=0-3' });
    assert.equal(ranged.status, 206);
    assert.equal(seen.at(-1).range, 'bytes=0-3');
    assert.equal(ranged.headers.get('content-range'), 'bytes 0-3/10');
    assert.equal((await ranged.text()).length, 4);

    // Unknown routes pass the service's own status through.
    const missing = await get(base, '/api/moviesapi/nope/');
    assert.equal(missing.status, 404);

    // Non-GET methods are refused before touching the service.
    const posted = await fetch(base + '/api/moviesapi/search/?q=x', { method: 'POST' });
    assert.equal(posted.status, 405);
  } finally {
    Object.assign(process.env, { MOVIES_API_BASE: saved.movies, GAMES_API_BASE: saved.games, MUSIC_API_BASE: saved.music });
    for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key];
    await new Promise(resolve => site.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
  }
});

test('rubiks api proxy reports an unreachable service instead of hanging', async () => {
  const site = createSlipstreamServer();
  const sitePort = await listen(site);
  const saved = process.env.MUSIC_API_BASE;
  // Port 1 refuses connections immediately on every platform.
  process.env.MUSIC_API_BASE = 'http://127.0.0.1:1';
  try {
    const response = await get('http://127.0.0.1:' + sitePort, '/api/musicapi/search?q=x');
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.match(body.error, /MusicAPI is unreachable/);
    assert.match(body.error, /MUSIC_API_BASE/);
  } finally {
    if (saved === undefined) delete process.env.MUSIC_API_BASE;
    else process.env.MUSIC_API_BASE = saved;
    await new Promise(resolve => site.close(resolve));
  }
});
