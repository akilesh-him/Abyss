/* Header-shape conversion between bare-mux 2.x and epoxy-transport 3.x.

   bare-mux 2.x hands a transport a plain header object and reads the response
   headers back as an object (`new Headers(response.headers)` plus a raw copy
   for Ultraviolet's own rewriting). epoxy-transport 3.x speaks the bare-mux
   3.x shape instead: it iterates the request headers as [name, value] pairs
   and answers with a pair array. Pointing bare-mux straight at
   /epoxy/index.mjs therefore failed every request - "headers is not
   iterable" - and switching the package to the 2.x build fixed that but broke
   the v2 engine, which wants the pair array. Convert at the boundary and both
   engines can share one epoxy build. Kept import-free so it can be unit
   tested without a browser or the engine bundle. */

export function requestPairs(headers) {
  if (!headers) return [];
  if (Array.isArray(headers)) return headers;
  if (typeof headers.entries === "function") return [...headers.entries()];
  var pairs = [];
  for (var name of Object.keys(headers)) {
    var value = headers[name];
    if (Array.isArray(value)) {
      for (var item of value) pairs.push([name, item]);
    } else if (value !== undefined && value !== null) {
      pairs.push([name, String(value)]);
    }
  }
  return pairs;
}

export function responseHeaders(entries) {
  var headers = {};
  for (var [rawName, rawValue] of entries || []) {
    var name = String(rawName).toLowerCase();
    var value = typeof rawValue === "string" ? rawValue : String(rawValue);
    if (name === "set-cookie") {
      if (!Array.isArray(headers[name])) headers[name] = [];
      headers[name].push(value);
    } else if (headers[name] === undefined) {
      headers[name] = value;
    } else {
      headers[name] += ", " + value;
    }
  }
  return headers;
}
