/** Search engine used when the address bar input is not a URL. */
export const SEARCH_TEMPLATE = 'https://duckduckgo.com/?q='

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i
const HOST_RE = /^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i

/**
 * Turns address-bar input into a URL that is safe to hand to an iframe.
 * Bare hosts get `https://`, anything else becomes a search query.
 * Non-http(s) schemes (javascript:, data:, file:, ...) are rejected.
 */
export function toNavigableUrl(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null

  if (SCHEME_RE.test(raw)) {
    return /^https?:\/\//i.test(raw) ? raw : null
  }

  if (HOST_RE.test(raw) || raw.startsWith('localhost')) {
    return `https://${raw}`
  }

  return `${SEARCH_TEMPLATE}${encodeURIComponent(raw)}`
}

/** Hostname without the `www.` prefix, used for tab titles. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** Best-effort favicon for a tab, with a Globe icon fallback in the UI. */
export function faviconFor(url: string): string {
  try {
    const { hostname } = new URL(url)
    return `https://icons.duckduckgo.com/ip3/${hostname}.ico`
  } catch {
    return ''
  }
}
