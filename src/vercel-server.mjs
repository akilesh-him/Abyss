import { createSlipstreamServer } from './server.mjs';

export function createVercelServer(pathname) {
  const server = createSlipstreamServer();
  function route(req) {
    const url = new URL(req.url, 'http://localhost');
    req.url = pathname + url.search;
  }
  server.prependListener('request', route);
  server.prependListener('upgrade', route);
  return server;
}

export function createVercelHandler(pathname, options = {}) {
  const server = createSlipstreamServer();
  return (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const suffix = options.preservePath && url.pathname.startsWith(pathname + '/')
      ? url.pathname.slice(pathname.length)
      : '';
    req.url = pathname + suffix + url.search;
    server.emit('request', req, res);
  };
}
