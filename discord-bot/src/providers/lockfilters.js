import { env, truncate } from '../config.js';

/**
 * LockedFilters (https://lockedfilters.com/wiki) — tells which school/work
 * filters allow a domain. One check.all request covers every filter.
 */
const BASE_URL = 'https://lockedfilters.com/LockedFilters/v3/check.all';
const REQUEST_TIMEOUT_MS = 20 * 1000;
const cache = new Map();

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

async function requestCheck(domain) {
  const token = env('LF_API_KEY');
  const id = env('LF_ID');
  if (!token || !id) return null;

  const url = `${BASE_URL}/q.${encodeURIComponent(domain)}/a.rqst-rs/${encodeURIComponent(id)}?tkn=${encodeURIComponent(token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) return null;
  const body = await res.json();
  const results = body?.results;
  if (!results || typeof results !== 'object') return null;

  const unblocked = [];
  const blocked = [];
  for (const [name, result] of Object.entries(results)) {
    if (!result || result.error) continue;
    if (result.allow === true) unblocked.push(name);
    else if (result.allow === false) blocked.push(name);
  }
  unblocked.sort((a, b) => a.localeCompare(b));
  blocked.sort((a, b) => a.localeCompare(b));
  return { unblocked, blocked };
}

/** Return the cached or fresh LockedFilters summary for a deployed site URL. */
export async function checkSiteFilters(url) {
  const domain = domainOf(url);
  if (!domain) return null;
  if (cache.has(domain)) return cache.get(domain);

  try {
    const result = await requestCheck(domain);
    cache.set(domain, result);
    return result;
  } catch {
    return null;
  }
}

/** Short Discord field line: the filters that let this site through. */
export function formatFilterLine(result, max = 400) {
  if (!result) return '';
  if (result.unblocked.length === 0) return 'Unblocked at: none';
  const joined = result.unblocked.join(', ');
  return truncate(`Unblocked at: ${joined}`, max);
}
