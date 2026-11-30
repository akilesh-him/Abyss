export function parsePublicOrigins(value) {
  return new Set(value.split(',').map(value => value.trim()).filter(Boolean).map(value => {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
      throw new Error('PUBLIC_ORIGINS must contain comma-separated HTTP or HTTPS origins without paths.');
    return url.origin;
  }));
}

export function parseWispUrls(value) {
  return value.split(',').map(value => value.trim()).filter(Boolean).map(value => {
    const url = new URL(value);
    if (!['wss:', 'ws:'].includes(url.protocol) || url.username || url.password || url.hash)
      throw new Error('WISP_URLS must contain comma-separated WebSocket (ws:// or wss://) URLs without credentials or a fragment.');
    if (url.protocol === 'ws:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      throw new Error('WISP_URLS may only use ws:// for a relay on this machine; remote relays must use wss://.');
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url.href;
  });
}

export function allowedOrigin(origin, host, publicOrigins) {
  if (!origin) return true;
  if (origin === 'http://' + host || origin === 'https://' + host || publicOrigins.has(origin))
    return true;
  try {
    const originUrl = new URL(origin);
    const cleanHost = host ? host.split(':')[0] : '';
    const originHost = originUrl.hostname;
    if (
      (originHost === 'localhost' || originHost === '127.0.0.1' || originHost === '::1') &&
      (cleanHost === 'localhost' || cleanHost === '127.0.0.1' || cleanHost === '::1' || !cleanHost)
    ) {
      return true;
    }
    if (cleanHost && originHost === cleanHost) {
      return true;
    }
  } catch {}
  return false;
}
