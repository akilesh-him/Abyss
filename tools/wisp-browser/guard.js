/* Inspection deterrent for the packaged single-file build.
 *
 * This is a courtesy lock, not a security boundary. The HTML file *is* the
 * source, so anyone who can open it can read it (or copy it and strip this
 * script). What this does is make the usual casual routes — right click,
 * F12, Ctrl+Shift+I, Ctrl+U, docked DevTools — refuse with a clear message
 * instead of handing over the code.
 *
 * Runs as a classic script before the app module so it is already armed.
 */
(function () {
  "use strict";

  var MESSAGE = "Inspecting not allowed";
  var SUBTEXT = "Source inspection is disabled for this application.";
  var ID = "wb-guard";
  var STYLE_ID = "wb-guard-style";

  var locked = false;
  var overlay = null;
  var toast = null;
  var toastTimer = 0;
  var strikes = 0;
  var freezeTimer = 0;
  var observer = null;
  var keeping = false;

  var CSS = [
    "#" + ID + "{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;",
    "align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;",
    "background:#0b0c10;color:#e8eaf0;",
    "font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;",
    "-webkit-user-select:none;user-select:none;cursor:default}",
    "#" + ID + " strong{font-size:clamp(20px,3.6vw,30px);letter-spacing:-.01em;color:#ff7b7b}",
    "#" + ID + " small{color:#8b93a7;max-width:32em;font-size:13.5px}",
    "#" + ID + "-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);",
    "z-index:2147483647;padding:10px 16px;border-radius:10px;background:rgba(20,22,30,.96);",
    "border:1px solid #2b3140;color:#ffb3b3;font:600 13px/1.4 system-ui,sans-serif;",
    "pointer-events:none;opacity:0;transition:opacity .18s ease}",
    "#" + ID + "-toast.on{opacity:1}"
  ].join("");

  if (window[ID + "Locked"]) return;

  function installStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function paint() {
    var box = document.createElement("div");
    box.id = ID;
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-live", "assertive");
    box.setAttribute("aria-label", MESSAGE);
    var title = document.createElement("strong");
    title.textContent = MESSAGE;
    var note = document.createElement("small");
    note.textContent = " " + SUBTEXT;
    box.appendChild(title);
    box.appendChild(note);
    return box;
  }

  /* Someone with the console open can delete, hide or restyle the overlay;
   * put it back. Runs from the observer, so re-entry is blocked. */
  function keep() {
    if (!locked || !overlay || keeping) return;
    keeping = true;
    try {
      if (!overlay.isConnected) document.documentElement.appendChild(overlay);
      overlay.style.setProperty("display", "flex", "important");
      overlay.style.setProperty("visibility", "visible", "important");
      overlay.style.setProperty("opacity", "1", "important");
      overlay.style.setProperty("pointer-events", "auto", "important");
      if (overlay.hasAttribute("hidden")) overlay.removeAttribute("hidden");
    } finally {
      keeping = false;
    }
  }

  function freeze() {
    if (freezeTimer) return;
    freezeTimer = setInterval(function () {
      // Pauses immediately whenever DevTools is attached.
      debugger;
    }, 150);
  }

  function lock() {
    if (locked) return;
    locked = true;
    window[ID + "Locked"] = true;
    try {
      installStyles();
      overlay = paint();
      document.documentElement.appendChild(overlay);
      observer = new MutationObserver(keep);
      observer.observe(overlay, {
        attributes: true,
        attributeFilter: ["style", "class", "hidden"]
      });
      observer.observe(document.documentElement, { childList: true });
      if (document.body) observer.observe(document.body, { childList: true });
    } catch (error) {}
    freeze();
  }

  function notify() {
    if (locked) return;
    installStyles();
    if (!toast) {
      toast = document.createElement("div");
      toast.id = ID + "-toast";
      toast.setAttribute("role", "status");
      (document.body || document.documentElement).appendChild(toast);
    }
    toast.textContent = MESSAGE;
    toast.className = "on";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toast) toast.className = "";
    }, 1500);
  }

  function swallow(event) {
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") {
      event.stopImmediatePropagation();
    }
  }

  /* ---------------------------------------------------------- input blocks */

  window.addEventListener("contextmenu", function (event) {
    swallow(event);
    notify();
  }, true);

  window.addEventListener("dragstart", function (event) {
    if (!event.target || !event.target.closest) return;
    if (event.target.closest("a[href], img, canvas, video")) event.preventDefault();
  }, true);

  window.addEventListener("keydown", function (event) {
    var key = String(event.key || "").toUpperCase();
    var mod = event.ctrlKey || event.metaKey;
    var hit =
      key === "F12" ||
      (mod && event.shiftKey && (key === "I" || key === "J" || key === "C" ||
        key === "K" || key === "E" || key === "P")) ||
      (mod && !event.shiftKey && (key === "U" || key === "S"));
    if (!hit) return;
    swallow(event);
    notify();
  }, true);

  /* -------------------------------------------------------------- detection */

  function docked() {
    try {
      /* Chrome reports these in CSS pixels, so window zoom shrinks the delta. */
      return (window.outerWidth - window.innerWidth > 180) ||
             (window.outerHeight - window.innerHeight > 300);
    } catch (error) {
      return false;
    }
  }

  function paused() {
    try {
      var start = performance.now();
      // If the debugger is attached this statement stops here; the elapsed
      // time only exceeds the threshold after the user resumes.
      debugger;
      return (performance.now() - start) > 120;
    } catch (error) {
      return false;
    }
  }

  function check() {
    if (locked) return;
    if (paused()) {
      lock();
      return;
    }
    if (docked()) {
      strikes += 1;
      if (strikes >= 2) lock();
    } else {
      strikes = 0;
    }
  }

  installStyles();
  window.addEventListener("resize", check);
  setInterval(check, 1000);
  check();
})();
