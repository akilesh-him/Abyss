/* "Join Discord" menu in the Community chat sidebar.
 *
 * It lives above the signed-in user's row and unfolds three routes into the
 * same server:
 *   Open direct     -> the plain invite, opened in a new tab;
 *   Open via Proxy  -> the invite inside the built-in proxied browser, which
 *                      keeps its own session; without that browser the link
 *                      falls back to /api/app-proxy in a new tab;
 *   Open via WidgetApp -> WidgetBot's <widgetbot> embed in an in-page overlay,
 *                      so the server can be read without leaving Abyss.
 */

const INVITE = "https://discord.gg/GQksj9GhpK";
const SERVER_ID = "1567268990802329632";
const WIDGET_SRC = "https://cdn.jsdelivr.net/npm/@widgetbot/html-embed";

/* Same encoding as src/app-proxy-core.mjs: the path form carries the origin
 * base64url-encoded, so relative links inside the proxied page keep working. */
function base64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function proxyHref(invite) {
  let target;
  try {
    target = new URL(invite);
  } catch {
    return invite;
  }
  return "/api/app-proxy/" + base64Url(target.origin) + target.pathname + target.search;
}

const overlay = document.getElementById("discord-widget");
const stage = document.getElementById("discord-widget-stage");
const note = document.getElementById("discord-widget-note");
const closeButton = overlay ? overlay.querySelector(".discord-widget-close") : null;
let widgetScript = null;
let widgetMounted = false;
let previousFocus = null;

/* ---- the Join Discord dropdown ---- */

const invite = document.getElementById("chat-discord-invite");
const inviteToggle = document.getElementById("discord-invite-toggle");
const inviteMenu = document.getElementById("discord-invite-menu");

function setInviteMenu(open, restoreFocus = false) {
  if (!inviteToggle || !inviteMenu) return;
  inviteMenu.hidden = !open;
  inviteToggle.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    const first = inviteMenu.querySelector(".chat-discord-option");
    if (first) first.focus({ preventScroll: true });
  } else if (restoreFocus) {
    inviteToggle.focus({ preventScroll: true });
  }
}

if (inviteToggle && inviteMenu) {
  inviteToggle.addEventListener("click", () => setInviteMenu(inviteMenu.hidden));
  /* Choosing an option (including the widget, which opens its own overlay)
     closes the menu. */
  inviteMenu.addEventListener("click", (event) => {
    if (event.target.closest(".chat-discord-option")) setInviteMenu(false);
  });
  document.addEventListener("click", (event) => {
    if (inviteMenu.hidden || !invite || invite.contains(event.target)) return;
    setInviteMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || inviteMenu.hidden) return;
    event.preventDefault();
    setInviteMenu(false, true);
  });
}

const proxyLink = document.getElementById("discord-sign-proxy");
if (proxyLink) {
  proxyLink.href = proxyHref(INVITE);
  proxyLink.target = "_blank";
  proxyLink.rel = "noopener noreferrer";
  /* The request belongs in the app's own browser, not a native tab: that is
     where the proxied session, relay failover and sign-out live. */
  proxyLink.addEventListener("click", (event) => {
    const browser = window.SlipstreamBrowser;
    if (!browser || typeof browser.open !== "function") return;
    event.preventDefault();
    browser.open(INVITE);
  });
}

function loadWidgetScript() {
  if (widgetScript) return widgetScript;
  widgetScript = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = WIDGET_SRC;
    script.async = true;
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("The Discord widget script could not load.")));
    document.head.append(script);
  });
  widgetScript.catch(() => {
    widgetScript = null;
  });
  return widgetScript;
}

async function openWidget() {
  if (!overlay || !stage) return;
  previousFocus = document.activeElement;
  overlay.hidden = false;
  document.body.classList.add("discord-widget-open");
  if (closeButton) closeButton.focus({ preventScroll: true });
  if (widgetMounted) return;
  if (note) note.textContent = "Loading the Discord widget…";
  /* WidgetBot's html-embed mounts the <widgetbot> tags that exist when its
     script runs, so the tag goes in first and the script is fetched after it. */
  const widget = document.createElement("widgetbot");
  widget.setAttribute("server", SERVER_ID);
  widget.setAttribute("width", "800");
  widget.setAttribute("height", "600");
  stage.append(widget);
  try {
    await loadWidgetScript();
    window.setTimeout(() => {
      if (!widget.childElementCount) return;
      widgetMounted = true;
      if (note) note.textContent = "Embedded with WidgetBot. If this server has not enabled its widget, use Open direct instead.";
    }, 600);
  } catch (error) {
    widget.remove();
    widgetScript = null;
    if (note) note.textContent = (error.message || "The Discord widget could not open.") + " Use Open direct or Open via Proxy instead.";
  }
}

function closeWidget() {
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.body.classList.remove("discord-widget-open");
  if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus({ preventScroll: true });
}

const openButton = document.getElementById("discord-sign-widget");
if (openButton) openButton.addEventListener("click", () => void openWidget());

if (overlay) {
  overlay.querySelectorAll("[data-discord-close]").forEach((node) => {
    node.addEventListener("click", closeWidget);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !overlay.hidden) closeEvent(event);
  });
}

function closeEvent(event) {
  event.preventDefault();
  closeWidget();
}
