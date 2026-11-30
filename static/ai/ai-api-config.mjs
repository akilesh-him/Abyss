import { SURGE_MIRROR_HOSTS } from "../shared/surge-mirrors.mjs";

export const AI_PAGES_ORIGIN = "https://abyss-fr.pages.dev";
export { SURGE_MIRROR_HOSTS };

export function getAIAPIURL(path, hostname = globalThis.location?.hostname) {
  const base = SURGE_MIRROR_HOSTS.includes(hostname) ? AI_PAGES_ORIGIN : "";
  return base ? new URL(path, base).href : path;
}

export function isAllowedAIOrigin(origin) {
  if (origin === AI_PAGES_ORIGIN) return true;
  return SURGE_MIRROR_HOSTS.some((hostname) => origin === `https://${hostname}`);
}
