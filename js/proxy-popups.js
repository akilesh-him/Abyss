(function () {
  "use strict";
  var root, stage, popupFrame, popupClient, popupUrl = "", drag = null, generation = 0;
  function $(id) { return document.getElementById(id); }
  function validUrl(value, base) {
    try {
      var url = new URL(String(value || ""), base || location.href);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch (_) { return ""; }
  }
  function updateNav() {
    if (!$("proxy-popup-back")) return;
    $("proxy-popup-back").disabled = !popupClient || !popupClient.back;
    $("proxy-popup-forward").disabled = !popupClient || !popupClient.forward;
  }
  function close() {
    generation++;
    if (popupFrame) {
      try { popupFrame.src = "about:blank"; } catch (_) {}
      popupFrame.remove();
    }
    popupFrame = null; popupClient = null; popupUrl = "";
    if (root) root.hidden = true;
    updateNav();
  }
  function open(url, sourceWindow, label) {
    var destination = validUrl(url, sourceWindow && sourceWindow.location && sourceWindow.location.href);
    if (!destination || !root || !stage) return null;
    var current = ++generation;
    if (popupFrame) {
      try { popupFrame.src = "about:blank"; } catch (_) {}
      popupFrame.remove();
    }
    popupFrame = document.createElement("iframe");
    popupFrame.id = "proxy-popup-iframe";
    popupFrame.title = "Proxied popup";
    popupFrame.setAttribute("allow", "fullscreen; autoplay; clipboard-write; encrypted-media; gamepad");
    stage.replaceChildren(popupFrame);
    root.hidden = false;
    $("proxy-popup-title").textContent = String(label || new URL(destination).hostname || "App window").slice(0, 90);
    popupUrl = destination; popupClient = null; updateNav();
    try { popupFrame.contentWindow.opener = sourceWindow || null; } catch (_) {}
    var childWindow = popupFrame.contentWindow;
    window.SlipstreamProxy.createFrame(popupFrame, destination).then(function (client) {
      if (current !== generation || !popupFrame || root.hidden) return;
      popupClient = client;
      client.addEventListener("urlchange", function (event) {
        if (current !== generation) return;
        if (event.url) popupUrl = String(event.url);
        updateNav();
      });
      client.go(destination);
      try { popupFrame.contentWindow.opener = sourceWindow || null; } catch (_) {}
      updateNav();
    }).catch(function (error) {
      if (current !== generation) return;
      $("proxy-popup-title").textContent = "Popup couldn't load";
      console.error("Tardigrade popup proxy failed:", error);
    });
    return childWindow;
  }
  function installWindow(targetWindow, getBaseUrl, unrewriteUrl) {
    if (!targetWindow || targetWindow.__tardigradePopupBridgeInstalled) return;
    try { Object.defineProperty(targetWindow, "__tardigradePopupBridgeInstalled", { value: true }); } catch (_) {}
    var nativeOpen = targetWindow.open;
    function route(raw, source) {
      if (raw == null || String(raw).trim() === "") return null;
      var base = "";
      try { base = typeof getBaseUrl === "function" ? getBaseUrl() : targetWindow.location.href; } catch (_) {}
      var candidate = "";
      try { candidate = new URL(String(raw || ""), base || targetWindow.location.href).href; } catch (_) { return null; }
      try {
        if (typeof unrewriteUrl === "function") candidate = unrewriteUrl(candidate) || candidate;
      } catch (_) {}
      var destination = validUrl(candidate, base);
      if (!destination) return null;
      var host = targetWindow.parent;
      if (!host || !host.SlipstreamPopup) return null;
      return host.SlipstreamPopup.open(destination, source || targetWindow, new URL(destination).hostname);
    }
    try {
      targetWindow.open = function (url, target) {
        var name = String(target || "_blank").toLowerCase();
        if (name === "_self" || name === "_parent" || name === "_top")
          return typeof nativeOpen === "function" ? nativeOpen.apply(targetWindow, arguments) : null;
        return route(url || "", targetWindow) || null;
      };
    } catch (_) {}
    try {
      if (targetWindow.frameElement && targetWindow.frameElement.id === "proxy-popup-iframe") {
        var nativeClose = targetWindow.close;
        targetWindow.close = function () {
          try { targetWindow.parent.SlipstreamPopup.close(); }
          catch (_) { if (typeof nativeClose === "function") nativeClose.call(targetWindow); }
        };
      }
    } catch (_) {}
    function anchorFromEvent(event) {
      var node = event.target;
      return node && node.closest ? node.closest("a[href]") : null;
    }
    function handleLink(event) {
      if (event.defaultPrevented || (event.type === "click" && event.button !== 0) ||
          (event.type === "auxclick" && event.button !== 1)) return;
      var anchor = anchorFromEvent(event);
      if (!anchor) return;
      var target = String(anchor.getAttribute("target") || "").toLowerCase();
      if (!target || target === "_self" || target === "_parent" || target === "_top" || anchor.hasAttribute("download")) return;
      var child = route(anchor.href, targetWindow);
      if (!child) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    try {
      targetWindow.document.addEventListener("click", handleLink, true);
      targetWindow.document.addEventListener("auxclick", handleLink, true);
      targetWindow.document.addEventListener("submit", function (event) {
        var form = event.target;
        if (!form || !form.getAttribute) return;
        var target = String(form.getAttribute("target") || "").toLowerCase();
        if (!target || target === "_self" || target === "_parent" || target === "_top") return;
        if (String(form.method || "get").toLowerCase() !== "get") return;
        var action = validUrl(form.action || "", typeof getBaseUrl === "function" ? getBaseUrl() : targetWindow.location.href);
        if (!action) return;
        var destination = new URL(action);
        try {
          new FormData(form).forEach(function (value, key) {
            if (typeof value === "string") destination.searchParams.append(key, value);
          });
        } catch (_) { return; }
        if (!route(destination.href, targetWindow)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    } catch (_) {}
  }
  function installFrame(frame, getBaseUrl, unrewriteUrl) {
    if (!frame || frame.__tardigradePopupLoadHook) return;
    frame.__tardigradePopupLoadHook = true;
    frame.addEventListener("load", function () {
      try {
        if (frame.contentWindow && frame.contentWindow.location.href !== "about:blank")
          installWindow(frame.contentWindow, getBaseUrl, unrewriteUrl);
      } catch (_) {}
    });
  }
  function init() {
    root = $("proxy-popup"); stage = $("proxy-popup-stage");
    if (!root || !stage) return;
    $("proxy-popup-close").addEventListener("click", close);
    $("proxy-popup-back").addEventListener("click", function () { if (popupClient) popupClient.back(); });
    $("proxy-popup-forward").addEventListener("click", function () { if (popupClient) popupClient.forward(); });
    $("proxy-popup-reload").addEventListener("click", function () { if (popupClient) popupClient.reload(); });
    var bar = $("proxy-popup-drag");
    bar.addEventListener("pointerdown", function (event) {
      if (event.target.closest("button")) return;
      var rect = root.getBoundingClientRect();
      drag = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      root.style.left = rect.left + "px"; root.style.top = rect.top + "px";
      root.style.transform = "none";
      bar.setPointerCapture(event.pointerId);
    });
    bar.addEventListener("pointermove", function (event) {
      if (!drag) return;
      var left = Math.max(8, Math.min(window.innerWidth - root.offsetWidth - 8, drag.left + event.clientX - drag.x));
      var top = Math.max(8, Math.min(window.innerHeight - root.offsetHeight - 8, drag.top + event.clientY - drag.y));
      root.style.left = left + "px"; root.style.top = top + "px";
    });
    function stopDrag() { drag = null; }
    bar.addEventListener("pointerup", stopDrag); bar.addEventListener("pointercancel", stopDrag);
    document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !root.hidden) close(); });
  }
  document.addEventListener("DOMContentLoaded", init);
  window.SlipstreamPopup = { open: open, close: close };
  window.SlipstreamPopupBridge = { installWindow: installWindow, installFrame: installFrame };
})();