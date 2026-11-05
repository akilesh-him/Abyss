const STORAGE_KEY = "tardigrade_saved_workspace";

function normalizeRoute(value) {
  const route = String(value || "");
  return /^#(?:home|games|apps|movies|browser|links|ai|chat|settings|profile|account\/[a-zA-Z0-9_-]+|category\/[^#]{1,160}|search\/[^#]{1,300}|app\/[a-zA-Z0-9_-]+|play\/[a-zA-Z0-9_-]+)$/.test(route)
    ? route
    : null;
}

function normalizeUrl(value) {
  if (!value) return "";
  if (String(value).length > 2048) return "";
  try {
    const url = new URL(String(value));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export function normalizeWorkspace(value) {
  if (!value || typeof value !== "object") return null;
  const route = normalizeRoute(value.route);
  if (!route) return null;
  const gameId = typeof value.gameId === "string" && /^[^\u0000-\u001f]{1,160}$/.test(value.gameId)
    ? value.gameId
    : "";
  const browserUrl = normalizeUrl(value.browserUrl);
  return {
    route,
    gameId,
    browserUrl,
    savedAt: Number.isFinite(value.savedAt) ? value.savedAt : 0,
  };
}

export function createWorkspaceStore(storage, now = Date.now) {
  return {
    save(workspace) {
      const normalized = normalizeWorkspace({ ...workspace, savedAt: now() });
      if (!normalized) throw new TypeError("The current page cannot be saved as a workspace.");
      storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      return normalized;
    },
    load() {
      const serialized = storage.getItem(STORAGE_KEY);
      if (!serialized) return null;
      try {
        return normalizeWorkspace(JSON.parse(serialized));
      } catch {
        return null;
      }
    },
  };
}
