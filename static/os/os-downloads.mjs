
import fs from "./os-fs.mjs";

const DOWNLOAD_DIR = "/Downloads";
const MAX_NAME = 120;

const FILE_EXT =
  /\.(?:zip|rar|7z|tar|gz|tgz|xz|bz2|iso|img|apk|exe|msi|dmg|deb|rpm|jar|crx|xpi|docx?|xlsx?|pptx?|odt|ods|odp|epub|mobi|azw3|torrent|rom|bin|nsp|xci|cia|wbfs|gcm|wad|pak|xapk|obb)$/i;

const hooked = new WeakSet();
const watched = new WeakSet();
const skipped = new WeakSet();

function isDesktopLayout() {
  return document.body && document.body.getAttribute("data-layout") === "os";
}

function toast(message) {
  try {
    if (window.UBGUI && typeof window.UBGUI.toast === "function") window.UBGUI.toast(message);
  } catch {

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

  const raw = (anchor.getAttribute("href") || "").trim();
  if (anchor.hasAttribute("download")) return !!raw && !raw.startsWith("#");
  if (!raw || raw.startsWith("#")) return false;
  if (/^(javascript|mailto|tel):/i.test(raw)) return false;
  if (/^blob:/i.test(raw)) return true;

  if (/^data:/i.test(raw)) return false;
  return FILE_EXT.test(decodedTarget(anchor.href));
}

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

function onFrameClick(event) {
  if (!isDesktopLayout()) return;
  const target = event.target;
  const anchor = target && target.closest ? target.closest("a") : null;
  if (!anchor) return;
  if (skipped.delete(anchor)) return;
  if (!isDownloadAnchor(anchor)) return;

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
    return;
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

  setInterval(scan, 1000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start, { once: true });
} else {
  start();
}

window.OSDownloads = { refresh: scan, DOWNLOAD_DIR };
