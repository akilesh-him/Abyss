/* APK runtime entry point for ABYSS.
 *
 * Flow: pick or drop an .apk -> open an OS window immediately -> unpack the
 * archive, parse the binary manifest, extract the launcher icon and inspect
 * classes.dex -> render the result. Execution is reported honestly: this build
 * has no Dalvik engine, so the window shows what the app contains and what is
 * missing instead of pretending to run it.
 *
 * See docs/APK_RUNTIME.md for the discovery notes and the runtime options.
 */

import { ZipArchive } from "./zip.mjs";
import { parseAndroidManifest } from "./axml.mjs";
import { readIcon } from "./apk-icon.mjs";
import { inspectApkArchive, readDex } from "./dex.mjs";
import { createAndroidShim } from "./ui-shim.mjs";

const STYLE_ID = "abyss-apk-stylesheet";
const ICON_ID = "os-icon-apk";
const INPUT_ID = "abyss-apk-input";

let sequence = 0;

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const power = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (bytes / Math.pow(1024, power)).toFixed(power ? 1 : 0) + " " + units[power];
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const link = document.createElement("link");
  link.id = STYLE_ID;
  link.rel = "stylesheet";
  link.href = "js/runtimes/apk/apk.css?v=1";
  document.head.appendChild(link);
}

function logToConsole(packageName, level, message) {
  const prefix = "[apk" + (packageName ? ":" + packageName : "") + "]";
  if (level === "error") console.error(prefix, message);
  else if (level === "warn") console.warn(prefix, message);
  else console.log(prefix, message);
}

async function inspectApk(file) {
  const archive = await ZipArchive.fromBlob(file);
  const names = archive.names();
  const result = {
    size: file.size,
    name: file.name,
    entryCount: names.length,
    manifest: null,
    manifestError: null,
    icon: null,
    dex: [],
    dexNames: [],
    nativeLibs: [],
    architectures: [],
  };

  if (archive.has("AndroidManifest.xml")) {
    try {
      result.manifest = parseAndroidManifest(await archive.read("AndroidManifest.xml"));
    } catch (error) {
      result.manifestError = error.message;
    }
  } else {
    result.manifestError = "No AndroidManifest.xml in the archive";
  }

  const { dexNames, nativeLibs, architectures } = inspectApkArchive(archive);
  result.dexNames = dexNames;
  result.nativeLibs = nativeLibs;
  result.architectures = architectures;
  if (dexNames.length) result.dex = await readDex(archive, dexNames);

  try {
    result.icon = await readIcon(archive, result.manifest && result.manifest.icon);
  } catch (error) {
    result.iconError = error.message;
  }

  return result;
}

function metadataRows(report) {
  const manifest = report.manifest || {};
  const rows = [
    ["Package", manifest.packageName],
    ["Version", manifest.versionName ? manifest.versionName + (manifest.versionCode ? " (" + manifest.versionCode + ")" : "") : manifest.versionCode],
    ["Launcher", manifest.launcherActivity],
    ["minSdk", manifest.minSdk],
    ["targetSdk", manifest.targetSdk],
    ["Size", formatBytes(report.size)],
    ["Entries", report.entryCount],
  ];
  return rows.filter(([, value]) => value != null && value !== "");
}

function renderReport(container, report) {
  const manifest = report.manifest || {};
  const label = typeof manifest.label === "string" && !manifest.label.startsWith("@")
    ? manifest.label
    : manifest.packageName || report.name.replace(/\.apk$/i, "");

  const classCount = report.dex.reduce((total, dex) => total + (dex.classCount || 0), 0);
  const dexErrors = report.dex.filter((dex) => dex.error);

  const status = report.dexNames.length
    ? {
        tone: "warn",
        title: "Dalvik runtime not available",
        detail:
          "This build can unpack and inspect the APK, but it does not ship a Dalvik/ART engine, so the app cannot start. " +
          "Executing it needs a server-side Android container (Waydroid/Anbox) or an Android-x86 image in an emulator.",
      }
    : {
        tone: "error",
        title: "No classes.dex",
        detail: "The archive has no Dalvik bytecode, so there is nothing to execute.",
      };

  const dexLine = report.dexNames.length
    ? report.dex
        .map((dex) => (dex.error ? dex.name + " — " + dex.error : dex.name + " — " + dex.classCount + (dex.classCount === 1 ? " class" : " classes") + ", DEX v" + dex.version))
        .join(" · ")
    : "none";

  const native = report.nativeLibs.length
    ? report.nativeLibs.length + " native libraries (" + report.architectures.join(", ") + ") — unsupported in this milestone"
    : "none";

  container.innerHTML =
    '<div class="apk-app">' +
      '<header class="apk-head">' +
        '<div class="apk-icon" data-empty="' + String(!report.icon) + '">' +
          (report.icon ? "" : '<svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M17.6 9.5l1.6-2.8a.4.4 0 10-.7-.4L16.8 9A8.9 8.9 0 0012 8c-1.7 0-3.3.3-4.8 1L5.5 6.3a.4.4 0 00-.7.4l1.6 2.8A8 8 0 004 16h16a8 8 0 00-2.4-6.5zM9 13.3a1 1 0 110-2 1 1 0 010 2zm6 0a1 1 0 110-2 1 1 0 010 2z"/></svg>') +
        "</div>" +
        '<div class="apk-head-copy">' +
          "<h1>" + escapeHtml(label) + "</h1>" +
          "<p>" + escapeHtml(manifest.packageName || "unknown package") + "</p>" +
        "</div>" +
        '<span class="apk-badge" data-tone="' + status.tone + '">' + (report.dexNames.length ? "inspect only" : "invalid") + "</span>" +
      "</header>" +

      '<section class="apk-status" data-tone="' + status.tone + '" role="status">' +
        "<strong>" + escapeHtml(status.title) + "</strong>" +
        "<p>" + escapeHtml(status.detail) + "</p>" +
      "</section>" +

      '<section class="apk-grid">' +
        metadataRows(report)
          .map(([key, value]) => '<div class="apk-row"><span>' + escapeHtml(key) + "</span><b>" + escapeHtml(String(value)) + "</b></div>")
          .join("") +
      "</section>" +

      '<section class="apk-section">' +
        "<h2>Bytecode</h2>" +
        "<p>" + escapeHtml(dexLine) + "</p>" +
        (classCount ? "<p class=\"apk-muted\">" + classCount + (classCount === 1 ? " class" : " classes") + " across " + report.dexNames.length + (report.dexNames.length === 1 ? " dex file" : " dex files") + "</p>" : "") +
        (dexErrors.length ? '<p class="apk-muted">' + escapeHtml(dexErrors.map((d) => d.name + ": " + d.error).join("; ")) + "</p>" : "") +
      "</section>" +

      '<section class="apk-section">' +
        "<h2>Native code</h2>" +
        "<p>" + escapeHtml(native) + "</p>" +
      "</section>" +

      (manifest.permissions && manifest.permissions.length
        ? '<section class="apk-section"><h2>Permissions</h2><div class="apk-chips">' +
          manifest.permissions.map((permission) => '<span class="apk-chip">' + escapeHtml(permission.replace(/^android\.permission\./, "")) + "</span>").join("") +
          "</div></section>"
        : "") +

      (report.manifestError
        ? '<section class="apk-section"><h2>Manifest</h2><p class="apk-muted">' + escapeHtml(report.manifestError) + "</p></section>"
        : "") +
    "</div>";

  if (report.icon) {
    const image = document.createElement("img");
    image.alt = "";
    image.onload = () => URL.revokeObjectURL(image.src);
    image.src = URL.createObjectURL(report.icon.blob);
    container.querySelector(".apk-icon").appendChild(image);
  }

  return label;
}

function renderError(container, error) {
  container.innerHTML =
    '<div class="apk-app">' +
      '<section class="apk-status" data-tone="error" role="alert">' +
        "<strong>Could not read this APK</strong>" +
        "<p>" + escapeHtml(error && error.message ? error.message : String(error)) + "</p>" +
      "</section>" +
    "</div>";
}

function openWindow(title, viewId) {
  const view = document.createElement("section");
  view.className = "view apk-view-host";
  view.id = viewId;
  view.dataset.apkView = "true";
  document.getElementById("app").appendChild(view);

  const api = window.OSWindows;
  if (api && typeof api.open === "function") {
    return { view, win: api.open("apk-" + sequence, title, viewId) };
  }

  // No window manager (other layouts): show it as a page view instead.
  view.hidden = false;
  if (typeof window.showView === "function") window.showView(viewId);
  return { view, win: null };
}

export async function launchApk(file) {
  if (!file) throw new Error("No file selected");
  if (!/\.apk$/i.test(file.name || "")) throw new Error("Expected an .apk file");

  sequence += 1;
  const viewId = "v-apk-" + sequence;
  const { view, win } = openWindow(file.name, viewId);
  const body = win ? win.element.querySelector(".os-window-body") : view;
  const container = document.createElement("div");
  container.className = "apk-window";
  container.innerHTML = '<div class="apk-app"><p class="apk-muted">Reading ' + escapeHtml(file.name) + "…</p></div>";
  body.appendChild(container);

  try {
    const report = await inspectApk(file);
    const label = renderReport(container, report);
    if (win) {
      const title = win.element.querySelector(".os-window-title span");
      if (title) title.textContent = label;
    }
    if (report.nativeLibs.length) {
      logToConsole(report.manifest && report.manifest.packageName, "warn",
        "native libraries are not supported in this milestone: " + report.nativeLibs.length + " .so file(s)");
    }
    if (report.dexNames.length) {
      logToConsole(report.manifest && report.manifest.packageName, "warn",
        "no Dalvik engine is available, so the app was inspected but not executed");
    }
    if (report.manifestError) {
      logToConsole(null, "warn", "manifest: " + report.manifestError);
    }
    return report;
  } catch (error) {
    renderError(container, error);
    logToConsole(null, "error", error && error.message ? error.message : String(error));
    throw error;
  }
}

function ensureInput() {
  let input = document.getElementById(INPUT_ID);
  if (input) return input;
  input = document.createElement("input");
  input.type = "file";
  input.id = INPUT_ID;
  input.accept = ".apk,application/vnd.android.package-archive";
  input.hidden = true;
  input.addEventListener("change", () => {
    const file = input.files && input.files[0];
    if (file) launchApk(file).catch(() => {});
    input.value = "";
  });
  document.body.appendChild(input);
  return input;
}

export function pickApk() {
  ensureInput().click();
}

const APK_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M17.6 9.5l1.6-2.8a.4.4 0 10-.7-.4L16.8 9A8.9 8.9 0 0012 8c-1.7 0-3.3.3-4.8 1L5.5 6.3a.4.4 0 00-.7.4l1.6 2.8A8 8 0 004 16h16a8 8 0 00-2.4-6.5zM9 13.3a1 1 0 110-2 1 1 0 010 2zm6 0a1 1 0 110-2 1 1 0 010 2z"/></svg>';

function registerDesktopIcon() {
  const grid = document.querySelector(".os-icons");
  if (!grid || document.getElementById(ICON_ID)) return;
  const button = document.createElement("button");
  button.type = "button";
  button.id = ICON_ID;
  button.className = "os-icon";
  button.dataset.tone = "green";
  button.innerHTML = '<span class="os-icon-glyph" aria-hidden="true">' + APK_ICON_SVG + "</span><span>Android APK</span>";
  button.addEventListener("click", pickApk);
  grid.appendChild(button);
}

function registerDropTarget() {
  const desktop = document.getElementById("v-home") || document.body;
  desktop.addEventListener("dragover", (event) => {
    if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  desktop.addEventListener("drop", (event) => {
    const files = event.dataTransfer && event.dataTransfer.files;
    if (!files || !files.length) return;
    const apk = Array.from(files).find((file) => /\.apk$/i.test(file.name));
    if (!apk) return;
    event.preventDefault();
    launchApk(apk).catch(() => {});
  });
}

function init() {
  injectStyles();
  ensureInput();
  registerDesktopIcon();
  registerDropTarget();
  window.addEventListener("ubglayout", registerDesktopIcon);
}

window.ABYSSApk = {
  launch: launchApk,
  inspect: inspectApk,
  pick: pickApk,
  shim: createAndroidShim,
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
