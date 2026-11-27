/* Proxy downloads → Files.
 *
 * A download inside the proxy browser used to be fire-and-forget: the browser
 * saved it wherever the device saves files, and the desktop's Files app never
 * knew about it. This module turns every proxy download into a file in
 * /Downloads, so it shows up in Files, opens like any other file and can be
 * handed back to the device with Files' own Download action.
 *
 * Capture points (the proxy iframe is same-origin, so all of these work):
 *   - a click on a download link: `download` attribute, `blob:` target, or a
 *     link whose (decoded) proxied target is a binary file;
 *   - links whose target only reveals itself as a file through the response
 *     headers are still caught when they carry the download attribute.
 *
 * Cross-origin frames (games, VMs, apps) cannot be read by design, and the
 * classic, non-OS layout keeps the browser's normal download behaviour, so
 * nothing here takes a download away from a user who has no Files app.
 */
import fs from "./os-fs.mjs";

const DOWNLOAD_DIR = "/Downloads";
const MAX_NAME = 120;

/* Extensions a browser would download rather than render. Anything a browser
 * can display (html, images, pdf, media, text) is left as a normal click, so
 * this list only holds archives, installers, office files and disc/ROM images. */
const FILE_EXT =
  /\.(?:zip|rar|7z|tar|gz|tgz|xz|bz2|iso|img|apk|exe|msi|dmg|deb|rpm|jar|crx|xpi|docx?|xlsx?|pptx?|odt|ods|odp|epub|mobi|azw3|torrent|rom|bin|nsp|xci|cia|wbfs|gcm|wad|pak|xapk|obb)$/i;

const hooked = new WeakSet(); // documents with a click listener
const watched = new WeakSet(); // iframe elements with a load listener
const skipped = new WeakSet(); // anchors we let through to the browser

/* ---------- helpers ---------- */

function isDesktopLayout() {
  return document.body && document.body.getAttribute("data-layout") === "os";
}

function toast(message) {
  try {
    if (window.UBGUI && typeof window.UBGUI.toast === "function") window.UBGUI.toast(message);
  } catch {
    /* a missing toast host must never lose the saved file */
  }
}

function sanitize(name) {
  return String(name || "")
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME);
}

function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return value + " B";
  if (value < 1048576) return (value / 1024).toFixed(value < 10240 ? 1 : 0) + " KB";
  return (value / 1048576).toFixed(1) + " MB";
}

/* The engines put the real target in the path: /proxy/https%3A%2F%2F… and
 * /proxy-v2/<same>. Decoding is best effort — an opaque (or encrypted) target
 * simply keeps its proxied spelling, which is enough for the extension test. */
function decodedTarget(href) {
  let url;
  try {
    url = new URL(href, location.href);
  } catch {
    return String(href || "");
  }
  let path = url.pathname + url.search;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* leave it encoded */
  }
  return path;
}

function nameFromTarget(target) {
  try {
    const url = new URL(target, location.href);
    const base = url.pathname.split("/").filter(Boolean).pop() || "";
    return sanitize(decodeURIComponent(base));
  } catch {
    const base = String(target || "").split(/[?#]/)[0].split("/").filter(Boolean).pop() || "";
    return sanitize(base);
  }
}

function nameFromDisposition(header) {
  if (!header) return "";
  // RFC 5987 form wins when both are present.
  const extended = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(header);
  if (extended && extended[1]) {
    try {
      return sanitize(decodeURIComponent(extended[1].trim().replace(/^"|"$/g, "")));
    } catch {
      return sanitize(extended[1].trim().replace(/^"|"$/g, ""));
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|([^;]+))/i.exec(header);
  if (!plain) return "";
  return sanitize((plain[2] || plain[3] || "").trim());
}

function isDownloadAnchor(anchor) {
  if (!anchor || !anchor.getAttribute) return false;
  // Some frameworks set download="" on ordinary in-page links, so only a real
  // anchor to somewhere counts.
  const raw = (anchor.getAttribute("href") || "").trim();
  if (anchor.hasAttribute("download")) return !!raw && !raw.startsWith("#");
  if (!raw || raw.startsWith("#")) return false;
  if (/^(javascript|mailto|tel):/i.test(raw)) return false;
  if (/^blob:/i.test(raw)) return true;
  // data: links only count with a download attribute (checked above), because
  // without one the browser navigates to them.
  if (/^data:/i.test(raw)) return false;
  return FILE_EXT.test(decodedTarget(anchor.href));
}

/* Only writes into Downloads; the folder is created on demand so a guest
 * session with a fresh FS also has somewhere to put the file. */
async function uniquePath(name) {
  const clean = sanitize(name) || "download";
  const dot = clean.lastIndexOf(".");
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  let candidate = fs.join(DOWNLOAD_DIR, clean);
  for (let index = 1; await fs.stat(candidate); index += 1) {
    candidate = fs.join(DOWNLOAD_DIR, stem + " (" + index + ")" + ext);
  }
  return candidate;
}

function fetchThrough(win, href) {
  // blob:/data: belong to this origin, so the parent can read them directly;
  // proxied URLs must go through the frame so its engine handles the request.
  const target = /^(blob|data):/i.test(href) ? window : win || window;
  const fetcher = target && typeof target.fetch === "function" ? target.fetch.bind(target) : fetch.bind(window);
  return fetcher(href, { credentials: "include" });
}

async function fetchDownload(win, href) {
  const response = await fetchThrough(win, href);
  if (!response.ok) throw new Error("HTTP " + response.status);
  const header = response.headers.get("content-disposition") || "";
  const blob = await response.blob();
  return {
    blob,
    filename: nameFromDisposition(header),
    type: blob.type || response.headers.get("content-type") || "",
  };
}

async function saveDownload(win, anchor) {
  const href = anchor.href;
  const attribute = sanitize(anchor.getAttribute("download") || "");
  let file;
  try {
    file = await fetchDownload(win, href);
  } catch (error) {
    // Nothing was captured: put the download back in the browser's hands.
    skipped.add(anchor);
    try {
      anchor.click();
    } catch {}
    toast("That download could not be saved to Files (" + (error.message || "network error") + ")");
    return;
  }

  const name = file.filename || attribute || nameFromTarget(decodedTarget(href)) || "download";
  try {
    await fs.mkdir(DOWNLOAD_DIR);
    const path = await uniquePath(name);
    await fs.writeFile(path, file.blob);
    const label = fs.baseName(path);
    toast(label + " · " + formatSize(file.blob.size) + " saved to Files › Downloads");
    window.dispatchEvent(
      new CustomEvent("abyss-download-saved", {
        detail: { path, name: label, size: file.blob.size, type: file.type },
      }),
    );
  } catch (error) {
    toast("Could not save " + name + " to Files: " + (error.message || "storage error"));
  }
}

/* ---------- frame capture ---------- */

function onFrameClick(event) {
  if (!isDesktopLayout()) return;
  const target = event.target;
  const anchor = target && target.closest ? target.closest("a") : null;
  if (!anchor) return;
  if (skipped.delete(anchor)) return;
  if (!isDownloadAnchor(anchor)) return;
  // Cancel the click before the browser starts its own save, then read the
  // file ourselves. preventDefault also stops a proxied attachment response
  // from replacing the page with a download prompt.
  event.preventDefault();
  void saveDownload(event.view || anchor.ownerDocument.defaultView || window, anchor);
}

function hookFrame(frame) {
  if (!frame || !watched.has(frame)) {
    if (frame) {
      watched.add(frame);
      frame.addEventListener("load", () => hookFrame(frame));
    }
  }
  let doc = null;
  try {
    doc = frame.contentDocument;
  } catch {
    return; // cross-origin: the browser keeps handling its downloads
  }
  if (!doc || hooked.has(doc)) return;
  hooked.add(doc);
  doc.addEventListener("click", onFrameClick, true);
}

function scan() {
  document.querySelectorAll("iframe").forEach(hookFrame);
}

function start() {
  scan();
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!node || node.nodeType !== 1) continue;
        if (node.tagName === "IFRAME") hookFrame(node);
        else if (node.querySelectorAll) node.querySelectorAll("iframe").forEach(hookFrame);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  // A proxied page can replace its document without a matching iframe load
  // event (document.write / document.open); the poll re-hooks the new one.
  setInterval(scan, 1000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start, { once: true });
} else {
  start();
}

window.OSDownloads = { refresh: scan, DOWNLOAD_DIR };
