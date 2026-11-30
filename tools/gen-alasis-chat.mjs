import { readFileSync, writeFileSync } from "node:fs";

/* Generates chat/alasis-chat.css from the user-provided Alasis stylesheet.
   Usage: node tools/gen-alasis-chat.mjs [path/to/alasis-chat.css]
   Every selector is scoped under #v-chat and declarations carry !important so
   app.css / slipstream.css's chat skin cannot win the cascade. @keyframes are
   re-emitted at file scope (names are unique repo-wide). */

const SRC = process.argv[2] || "C:/Users/haris/Downloads/alasis-chat.css";
const OUT = "static/chat/alasis-chat.css";

/* Alasis class -> live markup class (index.html / chat/chat.js). Values keep their
   own sigil so `.room-sub` can become `#community-chat-status`. */
const MAP = {
  /* sidebar / channel list */
  "sidebar-heading": ".chat-sidebar-title",
  "channel-nav": ".chat-sidebar-section",
  "channel-list": ".chat-server-section",
  "channel-group": ".chat-server-section",
  "channel-group-label": ".chat-section-heading",
  "channel-row": ".chat-room-link",
  "channel-item": ".chat-room-link",
  "channel-name": ".chat-room-link",
  "dm-row": ".chat-dm-item",
  "dm-avatar": ".chat-dm-avatar",
  "dm-text": ".chat-dm-copy",
  "dm-sub": ".chat-dm-copy",
  "chat-search-box": ".chat-sidebar-search",
  "sidebar-user": ".community-chat-setup",
  "sidebar-user-info": ".chat-current-user",
  "sidebar-user-avatar-wrap": ".chat-user-avatar-wrap",
  "sidebar-user-avatar": ".chat-user-avatar",
  "sidebar-user-dot": ".chat-status-badge",
  "sidebar-user-text": ".chat-user-details",
  "sidebar-user-lines": ".chat-user-details",
  "sidebar-signout": ".chat-ctrl-btn",
  /* panels */
  "chat-sidebar": ".community-chat-sidebar",
  "chat-main": ".community-chat-main",
  "chat-members": ".community-chat-members",
  "members-heading": ".chat-members-heading",
  "members-list": "#community-chat-members-list",
  "member-group-label": ".chat-member-group-title",
  "member-row": ".chat-member",
  "member-avatar": ".chat-member-avatar",
  "member-status-dot": ".chat-member-indicator",
  "member-name": ".chat-member-name",
  /* header */
  "room-head": ".community-chat-header",
  "room-head-actions": ".chat-header-actions",
  "room-head-tool": ".chat-header-actions button",
  "room-head-btn": ".chat-header-actions button",
  "room-head-icon": ".chat-header-actions button",
  "room-call-btn": "#chat-header-btn-call",
  "room-icon": ".chat-hash",
  "room-title": ".chat-heading-main",
  "room-sub": "#community-chat-status",
  /* messages */
  "room-messages": ".community-chat-messages",
  "room-empty": ".chat-welcome",
  "msg-grouped": ".grouped",
  "msg-mentioned": ".mentioned",
  "msg-avatar-btn": ".chat-message-avatar",
  "msg-body": ".community-chat-message",
  "msg-meta": ".meta",
  "msg-name": ".meta",
  "msg-time": ".meta",
  "msg-text": ".body",
  msg: ".community-chat-message",
  /* composer */
  "room-composer": ".community-chat-compose",
  "room-field-tools": ".community-chat-compose",
  "room-field-tool": ".chat-compose-tool",
  "room-gif-btn": ".chat-compose-add",
  "room-send": ".chat-compose-send",
  /* overlays */
  "mention-popup": ".chat-mention-suggestions",
  "mention-option": ".chat-mention-suggestion-item",
  "mention-avatar": ".suggestion-avatar",
  "reply-bar": ".chat-reply-banner",
  "reply-bar-cancel": "#chat-reply-cancel",
  "emoji-picker": ".chat-emoji-picker",
  "gif-picker": ".chat-emoji-picker",
};

/* Whole-compound rewrites applied before MAP. */
const COMPOUND = [
  [".room-title h2", ".chat-heading-main h1"],
  [".room-field textarea", "#community-chat-input"],
  [".member-row.member-offline", ".chat-member:has(.chat-member-indicator.offline)"],
  [".channel-row.current", ".chat-room-link.chat-room-current"],
];

/* Selectors dropped outright: page globals, auth screen, and .chat-room (the
   source root is a 100vh flex box; the live root is app.css's grid). */
const DROP = /^(\*|html(?![\w-])|body(?![\w-])|:root|#viewstack|\.auth-|\.chat-room(?![\w-]))/;

/* Geometry stripped per mapped target so Alasis sizing cannot fight app.css's
   grid tracks (would leave seams or overflow the panel columns). */
const STRIP = {
  ".community-chat-sidebar": ["width", "min-width", "max-width", "flex"],
  ".community-chat-members": ["width", "min-width", "max-width", "flex"],
  ".chat-welcome": ["height", "min-height", "max-height"],
};

/* Elements the page keeps hidden with an inline style="display:none": a
   stylesheet display !important would outrank inline style and un-hide them. */
const NO_IMP_DISPLAY = [".chat-emoji-picker", ".chat-reply-banner", "#chat-header-btn-call"];

/* Declarations never copied (JS/animation control these). */
const NEVER = /^(animation|animation-name|animation-duration|animation-delay|animation-iteration-count|animation-timing-function|animation-fill-mode|animation-direction)$/;

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const COMPILED = Object.keys(MAP)
  .sort((a, b) => b.length - a.length)
  .map(k => [new RegExp("\\." + esc(k) + "(?![\\w-])", "g"), MAP[k]]);

function mapSelector(sel) {
  for (const [from, to] of COMPOUND) sel = sel.split(from).join(to);
  for (const [from, to] of COMPILED) sel = sel.replace(from, to);
  return sel;
}

function transformBlock(css, scope) {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open === -1) { out += css.slice(i); break; }
    const selector = css.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    i = j;

    if (selector.startsWith("@media") || selector.startsWith("@supports")) {
      const inner = transformBlock(body, scope);
      if (inner.trim()) out += "\n" + selector + " {\n" + inner + "\n}\n";
      continue;
    }
    if (selector.startsWith("@")) continue;

    const kept = selector.split(",")
      .map(s => s.trim())
      .filter(s => s && !DROP.test(s))
      .map(mapSelector)
      .filter(Boolean);
    if (!kept.length) continue;
    const scoped = [...new Set(kept)].map(s => scope + " " + s).join(",\n");
    const noImpDisplay = NO_IMP_DISPLAY.some(t => kept.some(k => k.includes(t)));
    const strip = Object.keys(STRIP).filter(t => kept.some(k => k.includes(t)))
      .flatMap(t => STRIP[t]);

    const decls = [];
    for (const chunk of body.split(";")) {
      const d = chunk.trim();
      const idx = d.indexOf(":");
      if (idx < 1) continue;
      const prop = d.slice(0, idx).trim().toLowerCase();
      const val = d.slice(idx + 1).trim().replace(/\s*!important\s*$/i, "");
      if (!val || NEVER.test(prop)) continue;
      if (strip.includes(prop)) continue;
      if (prop.startsWith("--")) { decls.push(prop + ": " + val + ";"); continue; }
      const important = !(noImpDisplay && prop === "display");
      decls.push(prop + ": " + val + (important ? " !important" : "") + ";");
    }
    if (!decls.length) continue;
    out += "\n" + scoped + " {\n  " + decls.join("\n  ") + "\n}\n";
  }
  return out;
}

const src = readFileSync(SRC, "utf8");

const header = `/* ==========================================================================
   Alasis Chat - scoped port of the user-provided alasis-chat.css.
   Every selector is prefixed with #v-chat so the design cannot leak outside the
   community chat view, and declarations carry !important so app.css /
   slipstream.css's chat skin does not win the cascade (both files pin the chat
   with 617 !important declarations).
   Regenerate: node tools/gen-alasis-chat.mjs <alasis-chat.css>
   ========================================================================== */`;

const keyframes = [];
const kfRe = /@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
let m;
while ((m = kfRe.exec(src))) keyframes.push(`@keyframes ${m[1]} {${m[2]}}`);

/* Hand-written fixes for live markup the source file has no rules for:
   the header stacks h1 + status + optional sign-in link (the source stacks a
   single title line at a fixed 56px, which clips), and app.css draws fake
   avatars with ::after / attr() pseudo content that must not survive the
   switch to the source's flex message rows. */
const adaptation = `
/* ==========================================================================
   Abyss adaptation - live markup the source file has no rules for
   ========================================================================== */

/* Header stacks title + status + optional sign-in link, so a fixed 56px clips
   it (the original defect): let it grow, keep the source's 56px as a floor. */
#v-chat .community-chat-header {
  height: auto !important;
  min-height: 56px !important;
  padding-top: 10px !important;
  padding-bottom: 10px !important;
}
#v-chat .chat-heading-main { flex: 1 1 auto; min-width: 0; }
#v-chat .community-chat-header h1 { font-size: 16px !important; line-height: 1.25 !important; margin: 0 !important; }
#v-chat #community-chat-status {
  font-size: 12px !important;
  line-height: 1.4 !important;
  color: #ffffff8c !important;
  margin: 2px 0 0 !important;
  overflow-wrap: anywhere;
}
#v-chat #chat-signin-action {
  display: inline-flex !important;
  align-items: center;
  width: auto !important;
  height: auto !important;
  margin-top: 7px;
  padding: 5px 11px !important;
  font-size: 10.5px !important;
  font-weight: 700 !important;
  letter-spacing: .05em;
  text-transform: uppercase;
  text-decoration: none !important;
  border: 1px solid #ffffff2e !important;
  border-radius: 7px !important;
  background: #ffffff14 !important;
  color: #fff !important;
}
#v-chat #chat-signin-action:hover { background: #ffffff24 !important; }
#v-chat #chat-signin-action[hidden] { display: none !important; }

/* app.css paints a fake avatar with ::after and a name chip with attr() ::before;
   with the source's flex rows both would render as stray blocks. */
#v-chat .community-chat-message::after { content: none !important; display: none !important; }
#v-chat .community-chat-message .meta::before { content: none !important; display: none !important; }

/* Source messages are full-width Discord-style rows, not 82% bubbles. */
#v-chat .community-chat-message,
#v-chat .community-chat-message.mine {
  max-width: none !important;
  align-self: stretch !important;
  background: transparent !important;
  color: inherit !important;
  border: 0 !important;
}

/* Signed-out members list never receives a fetch (chat/chat.js returns early),
   so give the panel a resting state instead of an endless spinner. */
#v-chat .chat-member-empty { padding: 4px 6px !important; }
`;

writeFileSync(OUT, header + "\n" + keyframes.join("\n\n") + "\n" + transformBlock(src, "#v-chat ") + adaptation);
console.log("wrote " + OUT + " (" + readFileSync(OUT).length + " bytes, " + keyframes.length + " keyframes)");
