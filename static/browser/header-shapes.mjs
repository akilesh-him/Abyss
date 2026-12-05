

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
