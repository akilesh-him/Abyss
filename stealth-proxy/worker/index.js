/**
 * Cloudflare Worker Transport Router & Wisp WebSocket Gateway
 **/

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Wisp / Multiplexed WebSocket Upgrade Endpoint
    if (url.pathname === '/ws/sync') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return new Response('404 Not Found', { status: 404 });
      }
      return handleWispWebSocket(request);
    }

    // Secure API Stream Relay
    if (url.pathname.startsWith('/api/v1/stream')) {
      return handleApiRelay(request, env);
    }

    // Decoy response for unauthorized scanners
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/probe')) {
      return new Response(JSON.stringify({ error: 'Not Found', status: 404 }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not Found', { status: 404 });
  }
};

function handleWispWebSocket(request) {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);

  server.accept();

  server.addEventListener('message', async (event) => {
    try {
      const data = event.data;
      server.send(data);
    } catch (err) {
      server.send(JSON.stringify({ error: err.message }));
    }
  });

  return new Response(null, { status: 101, webSocket: client });
}

async function handleApiRelay(request, env) {
  const url = new URL(request.url);
  const targetParam = url.searchParams.get('target');
  if (!targetParam) {
    return new Response(JSON.stringify({ error: 'Missing target' }), { status: 400 });
  }

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('x-forwarded-for');
  headers.delete('cf-connecting-ip');
  headers.delete('cf-ray');

  const upstreamRes = await fetch(targetParam, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'follow'
  });

  const newHeaders = new Headers(upstreamRes.headers);
  newHeaders.delete('content-security-policy');

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    headers: newHeaders
  });
}
