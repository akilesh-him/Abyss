/* Live Discord presence card in the Settings view.
 *
 * Lanyard exposes a user's presence as plain JSON, so the card needs no bot,
 * no gateway socket and no server of our own: one fetch, then a slow poll
 * while the tab is visible.
 */

const USER_ID = "1386449446459412511";
const API = `https://api.lanyard.rest/v1/users/${USER_ID}`;
const POLL_MS = 30000;
const REQUEST_MS = 8000;
const COPIED_MS = 1600;

/* Nitro display-name fonts that are also on Google Fonts, keyed by Discord's
   display_name_styles.font_id. Anything not listed (gg Sans, Néo-Castel,
   Sinistre, …) is not freely available and falls back to the site display font. */
const FONTS = {
  1: "Bangers",
  2: "BioRhyme",
  3: "Cherry Bomb One",
  4: "Chicle",
  6: "MuseoModerno",
  8: "Pixelify Sans",
  12: "Zilla Slab",
  13: "Playpen Sans"
};
const loadedFonts = new Set();

const STATUS = {
  online: { label: "Online" },
  idle: { label: "Idle" },
  dnd: { label: "Do not disturb" },
  offline: { label: "Offline" }
};

const card = document.getElementById("discord-card");
const avatar = document.getElementById("discord-card-avatar-img");
const decoration = document.getElementById("discord-card-decoration");
const dot = document.getElementById("discord-card-dot");
const statusLabel = document.getElementById("discord-card-status-label");
const name = document.getElementById("discord-card-name");
const handle = document.getElementById("discord-card-handle");
const activity = document.getElementById("discord-card-activity");
const copyButton = document.getElementById("discord-card-copy");

if (card && avatar && decoration && dot && statusLabel && name && handle && activity && copyButton) {
  let username = "";
  let loaded = false;
  let inFlight = false;
  let poll = 0;
  let copyTimer = 0;

  function defaultAvatar() {
    /* Discord derives the fallback avatar from the snowflake. */
    let index = 0;
    try {
      index = Number((BigInt(USER_ID) >> 22n) % 6n);
    } catch {
      index = 0;
    }
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  }

  function avatarUrl(user) {
    const hash = user && typeof user.avatar === "string" ? user.avatar : "";
    if (!hash) return defaultAvatar();
    const ext = hash.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${USER_ID}/${hash}.${ext}?size=128`;
  }

  /* Nitro avatar decoration: Discord serves presets from its CDN by asset id, and
     "passthrough" keeps the animated ones animating. */
  function decorationUrl(hash) {
    return `https://cdn.discordapp.com/avatar-decoration-presets/${hash}.png?size=96&passthrough=true`;
  }

  function loadFont(family) {
    if (loadedFonts.has(family)) return;
    loadedFonts.add(family);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}&display=swap`;
    document.head.append(link);
  }

  /* Nitro display-name style: a font and a list of RGB integers turned into
     gradient text. */
  function nameStyle(styles) {
    const family = styles && FONTS[styles.font_id];
    if (family) {
      name.style.fontFamily = `"${family}", var(--display)`;
      loadFont(family);
    } else {
      name.style.fontFamily = "";
    }

    const colors = styles && Array.isArray(styles.colors) ? styles.colors : [];
    const stops = colors
      .filter((value) => Number.isInteger(value) && value >= 0 && value <= 0xffffff)
      .map((value) => `#${value.toString(16).padStart(6, "0")}`);
    if (stops.length < 2) {
      name.classList.remove("is-gradient");
      name.style.backgroundImage = "";
      return;
    }
    name.style.backgroundImage = `linear-gradient(90deg, ${stops.join(", ")})`;
    name.classList.add("is-gradient");
  }

  function activityOf(data) {
    const activities = Array.isArray(data.activities) ? data.activities : [];

    /* 1. Spotify, which Lanyard reports both as an activity and on its own. */
    const spotify = data.spotify && data.spotify.song ? data.spotify : null;
    if (spotify) return { text: `Listening to ${spotify.song}`, kind: "spotify" };
    const spotifyActivity = activities.find((item) => item && item.type === 2);
    if (spotifyActivity) {
      const song = spotifyActivity.details || spotifyActivity.state || spotifyActivity.name;
      if (song) return { text: `Listening to ${song}`, kind: "spotify" };
    }

    /* 2. A game: activity type 0 is "playing". */
    const game = activities.find((item) => item && item.type === 0 && item.name);
    if (game) return { text: `Playing ${game.name}`, kind: "playing" };

    /* 3. Custom status text: activity type 4, text in "state". */
    const custom = activities.find((item) => item && item.type === 4);
    const text = custom && typeof custom.state === "string" ? custom.state.trim() : "";
    if (text) return { text, kind: "custom" };

    /* 4. Nothing set: say what the status dot already says. */
    const status = STATUS[data.discord_status] || STATUS.offline;
    return { text: status.label, kind: "status" };
  }

  function render(data) {
    const user = data && data.discord_user ? data.discord_user : {};
    const status = STATUS[data.discord_status] ? data.discord_status : "offline";
    const current = activityOf(data);

    username = typeof user.username === "string" ? user.username : "";
    const display = (typeof user.global_name === "string" && user.global_name.trim()) || username;

    name.textContent = display || "Discord";
    handle.textContent = username ? `@${username}` : "";
    handle.hidden = !username;
    /* The status pill already states the presence, so the activity line only
       appears when there is something else to say. */
    activity.textContent = current.text;
    activity.hidden = current.kind === "status";
    card.dataset.activity = current.kind;
    card.dataset.status = status;
    dot.dataset.status = status;
    dot.setAttribute("aria-label", STATUS[status].label);
    statusLabel.textContent = STATUS[status].label;

    const source = avatarUrl(user);
    if (avatar.getAttribute("src") !== source) avatar.setAttribute("src", source);

    const decor = user.avatar_decoration_data;
    const decorHash = decor && typeof decor.asset === "string" ? decor.asset : "";
    if (decorHash) {
      const decorSource = decorationUrl(decorHash);
      if (decoration.getAttribute("src") !== decorSource) decoration.setAttribute("src", decorSource);
      decoration.hidden = false;
    } else {
      decoration.hidden = true;
      decoration.removeAttribute("src");
    }

    nameStyle(user.display_name_styles);

    copyButton.disabled = !username;
    card.dataset.state = "ready";
    card.removeAttribute("aria-busy");
    loaded = true;
  }

  function fail(message) {
    /* Stale presence is still better than an error flash: only the very first
       load has nothing to show. */
    if (loaded) {
      card.dataset.state = "stale";
      return;
    }
    name.textContent = "Discord";
    handle.hidden = true;
    activity.hidden = false;
    activity.textContent = message;
    card.dataset.state = "error";
    card.dataset.activity = "status";
    card.dataset.status = "offline";
    dot.dataset.status = "offline";
    dot.setAttribute("aria-label", STATUS.offline.label);
    statusLabel.textContent = STATUS.offline.label;
    avatar.src = defaultAvatar();
    decoration.hidden = true;
    decoration.removeAttribute("src");
    name.classList.remove("is-gradient");
    name.style.backgroundImage = "";
    name.style.fontFamily = "";
    card.removeAttribute("aria-busy");
  }

  async function load() {
    if (inFlight) return;
    inFlight = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_MS);
    try {
      const response = await fetch(API, {
        cache: "no-store",
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`Lanyard answered ${response.status}.`);
      const payload = await response.json();
      if (!payload || payload.success !== true || !payload.data) {
        throw new Error("Lanyard did not return presence.");
      }
      render(payload.data);
    } catch (error) {
      fail(error && error.name === "AbortError" ? "Presence timed out" : "Presence unavailable");
    } finally {
      clearTimeout(timeout);
      inFlight = false;
      schedule();
    }
  }

  function schedule() {
    clearTimeout(poll);
    if (document.hidden) return;
    poll = setTimeout(load, POLL_MS);
  }

  avatar.addEventListener("error", () => {
    const fallback = defaultAvatar();
    if (!avatar.src.endsWith(fallback.split("/").pop())) avatar.src = fallback;
  });

  function restoreCopyLabel() {
    copyButton.textContent = "Copy Username";
    copyButton.classList.remove("is-copied");
  }

  function flashCopy(label) {
    copyButton.textContent = label;
    copyButton.classList.add("is-copied");
    clearTimeout(copyTimer);
    copyTimer = setTimeout(restoreCopyLabel, COPIED_MS);
  }

  async function copyUsername() {
    if (!username) return;
    try {
      await navigator.clipboard.writeText(username);
      flashCopy("Copied!");
    } catch (error) {
      /* Clipboard API needs a secure context and permission; the old
         selection trick still works when it is refused. */
      try {
        const field = document.createElement("textarea");
        field.value = username;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.append(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("copy refused");
        flashCopy("Copied!");
      } catch {
        flashCopy("Copy failed");
      }
    }
  }

  copyButton.addEventListener("click", () => void copyUsername());

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(poll);
      return;
    }
    void load();
  });

  void load();
}
