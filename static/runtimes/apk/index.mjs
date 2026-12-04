/* APK runtime entry point for ABYSS.
 *
 * Flow: pick/drop an .apk (or open an installed store package) -> unpack it ->
 * parse the binary manifest -> load classes.dex -> start the launcher activity
 * on the in-page Dalvik interpreter built here.
 *
 * The app runs inside a sandboxed "device" surface in the window, with its log
 * streamed next to it. Anything the bundled framework layer cannot provide is
 * reported as a runtime error with the exact missing class/method instead of
 * being silently ignored.
 */

import { ZipArchive } from "./zip.mjs";
import { parseAndroidManifest } from "./axml.mjs";
import { readIcon } from "./apk-icon.mjs";
import { inspectApkArchive } from "./dex.mjs";
import { DexFile } from "./dex-reader.mjs";
import { DalvikVm } from "./dalvik.mjs";
import { createFramework } from "./framework.mjs";

const STYLE_ID = "abyss-apk-stylesheet";
const ICON_ID = "os-icon-apk";
const INPUT_ID = "abyss-apk-input";
const MAX_LOG_LINES = 400;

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
  link.href = "runtimes/apk/apk.css?v=2";
  document.head.appendChild(link);
}

function logToConsole(packageName, level, message) {
  const prefix = "[apk" + (packageName ? ":" + packageName : "") + "]";
  if (level === "error") console.error(prefix, message);
  else if (level === "warn") console.warn(prefix, message);
  else console.log(prefix, message);
}

function toast(message) {
  if (window.UBGUI && typeof window.UBGUI.toast === "function") window.UBGUI.toast(String(message));
  else logToConsole(null, "info", message);
}

/* ------------------------------------------------------------------ reading */

async function inspectApk(file) {
  const archive = await ZipArchive.fromBlob(file);
  const names = archive.names();
  const result = {
    size: file.size,
    name: file.name,
    entryCount: names.length,
    archive,
    manifest: null,
    manifestError: null,
    icon: null,
    dex: [],
    dexFiles: [],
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

  for (const name of dexNames) {
    try {
      const dex = new DexFile(await archive.read(name), name);
      result.dexFiles.push(dex);
      result.dex.push({ name, classCount: dex.classDefsSize, version: dex.version });
    } catch (error) {
      result.dex.push({ name, error: error.message });
    }
  }

  try {
    result.icon = await readIcon(archive, result.manifest && result.manifest.icon);
  } catch (error) {
    result.iconError = error.message;
  }

  return result;
}

function displayName(report) {
  const manifest = report.manifest || {};
  if (typeof manifest.label === "string" && !manifest.label.startsWith("@")) return manifest.label;
  return manifest.packageName || report.name.replace(/\.apk$/i, "");
}

function resolveActivity(report) {
  const manifest = report.manifest || {};
  const pkg = manifest.packageName || "";
  const qualify = (name) => {
    if (!name) return null;
    if (name.startsWith(".")) return pkg + name;
    if (!name.includes(".")) return pkg + "." + name;
    return name;
  };
  const declared = qualify(manifest.launcherActivity);
  if (declared) return declared;

  // No launcher in the manifest: pick the first class that looks like an Activity.
  for (const dex of report.dexFiles) {
    for (const name of dex.classNames()) {
      if (/Activity$/.test(name)) return name;
    }
  }
  for (const dex of report.dexFiles) {
    for (const name of dex.classNames()) {
      if (!/^android\.|^java\.|^kotlin\./.test(name)) return name;
    }
  }
  return null;
}

/* ----------------------------------------------------------------- shell UI */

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

  view.hidden = false;
  if (typeof window.showView === "function") window.showView(viewId);
  return { view, win: null };
}

function setWindowTitle(win, title) {
  if (!win || !win.element) return;
  const label = win.element.querySelector(".os-window-title span");
  if (label) label.textContent = title;
}

function shellMarkup(report) {
  const manifest = report.manifest || {};
  const classCount = report.dex.reduce((total, dex) => total + (dex.classCount || 0), 0);
  const dexErrors = report.dex.filter((dex) => dex.error);
  const native = report.nativeLibs.length
    ? report.nativeLibs.length + " native libraries (" + report.architectures.join(", ") + "), not loaded"
    : "none";

  const rows = [
    ["Package", manifest.packageName],
    ["Version", manifest.versionName ? manifest.versionName + (manifest.versionCode ? " (" + manifest.versionCode + ")" : "") : manifest.versionCode],
    ["Launcher", manifest.launcherActivity],
    ["minSdk", manifest.minSdk],
    ["targetSdk", manifest.targetSdk],
    ["Size", formatBytes(report.size)],
    ["Bytecode", classCount + (classCount === 1 ? " class" : " classes") + " in " + report.dexNames.length + " dex"],
    ["Native", native],
  ].filter(([, value]) => value != null && value !== "");

  return (
    '<div class="apk-run">' +
      '<header class="apk-head">' +
        '<div class="apk-icon" data-empty="' + String(!report.icon) + '">' +
          (report.icon ? "" : '<svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M17.6 9.5l1.6-2.8a.4.4 0 10-.7-.4L16.8 9A8.9 8.9 0 0012 8c-1.7 0-3.3.3-4.8 1L5.5 6.3a.4.4 0 00-.7.4l1.6 2.8A8 8 0 004 16h16a8 8 0 00-2.4-6.5zM9 13.3a1 1 0 110-2 1 1 0 010 2zm6 0a1 1 0 110-2 1 1 0 010 2z"/></svg>') +
        "</div>" +
        '<div class="apk-head-copy">' +
          "<h1>" + escapeHtml(displayName(report)) + "</h1>" +
          "<p>" + escapeHtml(manifest.packageName || "unknown package") + "</p>" +
        "</div>" +
        '<span class="apk-badge" data-tone="run" data-apk-state>starting</span>' +
      "</header>" +

      '<div class="apk-stage">' +
        '<div class="apk-device">' +
          '<div class="apk-statusbar"><span data-apk-clock></span><span>Abyss Android runtime</span></div>' +
          '<div class="apk-host" data-apk-host></div>' +
        "</div>" +
        '<aside class="apk-side">' +
          '<section class="apk-status" data-tone="run" data-apk-status role="status">' +
            "<strong>Starting the app…</strong>" +
            "<p>Loading classes.dex into the in-page Dalvik interpreter.</p>" +
          "</section>" +
          '<div class="apk-console" data-apk-log aria-live="polite"></div>' +
          '<div class="apk-actions">' +
            '<button type="button" class="apk-btn" data-apk-restart>Restart app</button>' +
            '<button type="button" class="apk-btn" data-apk-stop>Stop</button>' +
          "</div>" +
        "</aside>" +
      "</div>" +

      '<details class="apk-inspector">' +
        "<summary>Package inspector</summary>" +
        '<section class="apk-grid">' +
          rows.map(([key, value]) => '<div class="apk-row"><span>' + escapeHtml(key) + "</span><b>" + escapeHtml(String(value)) + "</b></div>").join("") +
        "</section>" +
        (manifest.permissions && manifest.permissions.length
          ? '<div class="apk-chips">' +
            manifest.permissions.map((permission) => '<span class="apk-chip">' + escapeHtml(permission.replace(/^android\.permission\./, "")) + "</span>").join("") +
            "</div>"
          : "") +
        (dexErrors.length ? '<p class="apk-muted">' + escapeHtml(dexErrors.map((dex) => dex.name + ": " + dex.error).join("; ")) + "</p>" : "") +
        (report.manifestError ? '<p class="apk-muted">' + escapeHtml(report.manifestError) + "</p>" : "") +
      "</details>" +
    "</div>"
  );
}

function mountIcon(container, report) {
  if (!report.icon) return;
  const slot = container.querySelector(".apk-icon");
  if (!slot) return;
  const image = document.createElement("img");
  image.alt = "";
  image.onload = () => URL.revokeObjectURL(image.src);
  image.src = URL.createObjectURL(report.icon.blob);
  slot.appendChild(image);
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

/* ---------------------------------------------------------------- execution */

function runApp(container, report, win) {
  const packageName = (report.manifest && report.manifest.packageName) || "app";
  const host = container.querySelector("[data-apk-host]");
  const status = container.querySelector("[data-apk-status]");
  const badge = container.querySelector("[data-apk-state]");
  const logBox = container.querySelector("[data-apk-log]");
  const clock = container.querySelector("[data-apk-clock]");
  const restart = container.querySelector("[data-apk-restart]");
  const stop = container.querySelector("[data-apk-stop]");

  let lines = 0;
  let vm = null;
  let stopped = false;

  if (clock) clock.textContent = "APK";

  const setStatus = (tone, title, detail) => {
    if (!status) return;
    status.dataset.tone = tone;
    status.innerHTML = "<strong>" + escapeHtml(title) + "</strong><p>" + escapeHtml(detail) + "</p>";
    if (badge) {
      badge.dataset.tone = tone;
      badge.textContent = tone === "run" ? "running" : tone === "error" ? "stopped" : "idle";
    }
  };

  const appendLog = (level, message) => {
    logToConsole(packageName, level, message);
    if (!logBox) return;
    const line = document.createElement("div");
    line.className = "apk-line";
    line.dataset.level = level;
    line.textContent = message;
    logBox.appendChild(line);
    lines += 1;
    while (lines > MAX_LOG_LINES && logBox.firstChild) {
      logBox.removeChild(logBox.firstChild);
      lines -= 1;
    }
    logBox.scrollTop = logBox.scrollHeight;
  };

  const framework = createFramework({
    host,
    packageName,
    log: appendLog,
    toast,
  });

  framework.onTitle = (title) => {
    setWindowTitle(win, title);
  };

  const dexErrors = report.dex.filter((dex) => dex.error);
  if (dexErrors.length) {
    appendLog("warn", "some dex files could not be read: " + dexErrors.map((dex) => dex.name).join(", "));
  }
  if (report.nativeLibs.length) {
    appendLog("warn", report.nativeLibs.length + " native .so libraries are present but cannot be loaded in the browser");
  }

  const activity = resolveActivity(report);
  if (!activity) {
    setStatus("error", "No entry point", "This APK has no launcher activity and no app classes to start.");
    appendLog("error", "no launcher activity found");
    return () => {};
  }

  vm = new DalvikVm({
    dexes: report.dexFiles,
    framework,
    log: appendLog,
    onStatus: (event) => {
      if (event.type === "error") {
        setStatus("error", "The app stopped", event.message);
        appendLog("error", event.message);
      }
    },
  });

  const bootActivity = () => {
    if (stopped) return;
    vm.start(vm.runActivityClass(activity));
  };

  setStatus("run", "Running " + activity.split(".").pop(), "Dalvik interpreter · " + report.dexFiles.length + " dex loaded");
  appendLog("info", "starting " + activity);
  try {
    bootActivity();
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    setStatus("error", "Could not start the app", message);
    appendLog("error", message);
  }

  if (restart) {
    restart.onclick = () => {
      if (vm) vm.stop();
      container.replaceChildren();
      container.appendChild(buildShell(report));
      mountIcon(container, report);
      runApp(container, report, win);
    };
  }
  if (stop) {
    stop.onclick = () => {
      stopped = true;
      if (vm) vm.stop();
      setStatus("idle", "Stopped", "The app is no longer running. Use Restart app to launch it again.");
      appendLog("info", "app stopped");
    };
  }

  return () => {
    stopped = true;
    if (vm) vm.stop();
  };
}

function buildShell(report) {
  const holder = document.createElement("div");
  holder.innerHTML = shellMarkup(report);
  return holder.firstElementChild;
}

async function startInto(container, report, win) {
  container.replaceChildren();
  const shell = buildShell(report);
  container.appendChild(shell);
  mountIcon(container, report);
  runApp(container, report, win);
}

/* -------------------------------------------------------------- entrypoints */

async function launchApk(file) {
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
    if (win) setWindowTitle(win, displayName(report));
    await startInto(container, report, win);
    return report;
  } catch (error) {
    renderError(container, error);
    logToConsole(null, "error", error && error.message ? error.message : String(error));
    throw error;
  }
}

function renderDownloadError(container, error, downloadUrl) {
  const message = error && error.message ? error.message : String(error);
  container.innerHTML =
    '<div class="apk-app">' +
      '<section class="apk-status" data-tone="error" role="alert">' +
        "<strong>Could not fetch this APK automatically</strong>" +
        "<p>" + escapeHtml(message) + "</p>" +
      "</section>" +
      '<section class="apk-section">' +
        "<h2>Download it instead</h2>" +
        '<p class="apk-muted">Save the package, then choose it below to run it.</p>' +
        '<div class="apk-actions">' +
          '<a class="apk-btn" href="' + escapeHtml(downloadUrl) + '" target="_blank" rel="noopener noreferrer" download>Download APK</a>' +
          '<button type="button" class="apk-btn" data-apk-pick>Choose downloaded APK</button>' +
        "</div>" +
      "</section>" +
    "</div>";
  container.querySelector("[data-apk-pick]").onclick = pickApk;
}

/* Opens an installed store package. The APK bytes are fetched through the
 * same-origin app proxy (which passes non-HTML bodies through) so the browser
 * is not blocked by the vendor's missing CORS headers. */
async function openPackage(options) {
  const config = typeof options === "string" ? { url: options } : options || {};
  const name = String(config.name || "Android app");
  const downloadUrl = String(config.url || "");
  const fetchUrl = String(config.proxiedUrl || downloadUrl);
  if (!fetchUrl) throw new Error("No APK URL provided");

  sequence += 1;
  const viewId = "v-apk-" + sequence;
  const { view, win } = openWindow(name, viewId);
  const body = win ? win.element.querySelector(".os-window-body") : view;
  const container = document.createElement("div");
  container.className = "apk-window";
  container.innerHTML = '<div class="apk-app"><p class="apk-muted">Downloading ' + escapeHtml(name) + "…</p></div>";
  body.appendChild(container);

  try {
    const response = await fetch(fetchUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(response.status === 413
        ? "This package is larger than the 15 MB limit for in-browser fetching."
        : "The APK download returned " + response.status + ".");
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error("The APK download was empty.");
    const file = new File([blob], /\.[a-z0-9]+$/i.test(config.file || "")
      ? config.file
      : name.replace(/[^a-z0-9._-]+/gi, "-") + ".apk", {
      type: "application/vnd.android.package-archive",
    });
    const report = await inspectApk(file);
    if (win) setWindowTitle(win, displayName(report));
    await startInto(container, report, win);
    return report;
  } catch (error) {
    renderDownloadError(container, error, downloadUrl);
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

function pickApk() {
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
  openPackage,
  inspect: inspectApk,
  pick: pickApk,
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
