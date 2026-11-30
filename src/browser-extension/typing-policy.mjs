export const MAX_TYPED_CHARACTERS = 1800;
export const TYPE_INTERVAL_MS = 100;

export function isGoogleDocsUrl(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "docs.google.com" &&
      /^\/document\/(?:u\/\d+\/)?d\/[^/]+(?:\/|$)/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function textCharacters(text) {
  return Array.from(text);
}
