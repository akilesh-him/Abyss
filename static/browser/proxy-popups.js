(function () {
  "use strict";
  var root, stage, popupFrame, popupClient, popupUrl = "", drag = null, generation = 0;
  function $(id) { return document.getElementById(id); }

  /* Identity providers refuse to complete a sign-in inside an embedded frame
     (the sign-in page checks its browsing context), and OAuth popups need a
     real opener. Auth destinations therefore open as a top-level window at the
     engine's own proxied URL, which keeps the proxy, its cookie jar and the
     opener relationship. Anything else keeps the in-page overlay, and a popup
     blocked by the browser falls back to the overlay too. */
  var AUTH_HOSTS = [
    "accounts.google.com",
    "oauth2.googleapis.com",
    "accounts.youtube.com",
    "login.microsoftonline.com",
    "login.live.com",
    "appleid.apple.com",
    "id.atlassian.com",
    "okta.com",
    "auth0.com",
  ];
  var AUTH_PATH = /(?:^|\/)(?:oauth2?|o\/oauth2|openid|sso|saml2?|authorize|signin|login|auth)(?:\/|$)/i;
  var AUTH_PARAMS = ["redirect_uri", "response_type", "client_id", "openid"];

  /* Extend the built-in list with window.SlipstreamPopupConfig.authHosts (or
     the same key on SlipstreamProxyConfig); authPopupPaths: false limits the
     popup path to known identity-provider hosts only. */
  function authHosts() {
    var config = window.SlipstreamPopupConfig || window.SlipstreamProxyConfig || {};
    var extra = config.authPopupHosts || config.authHosts || [];
    if (typeof extra === "string") extra = [extra];
    if (!Array.isArray(extra)) extra = [];
    return AUTH_HOSTS.concat(extra.map(function (host) { return String(host || ""); }));
  }

  function isAuthDestination(url) {
    try {
      var parsed = new URL(String(url || ""));
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
      var host = parsed.hostname.toLowerCase();
      var hosts = authHosts();
      for (var i = 0; i < hosts.length; i += 1) {
        var candidate = hosts[i].trim().toLowerCase().replace(/^\*?\./, "");
        if (!candidate) continue;
        if (host === candidate || host.endsWith("." + candidate)) return true;
      }
      var config = window.SlipstreamPopupConfig || window.SlipstreamProxyConfig || {};
      if (config.authPopupPaths === false) return false;
      if (AUTH_PATH.test(parsed.pathname)) return true;
      for (var j = 0; j < AUTH_PARAMS.length; j += 1)
        if (parsed.searchParams.has(AUTH_PARAMS[j])) return true;
    } catch (_) {}
    return false;
  }

  /* The engine's proxied URL is the frame's own src: everything before the
     final segment is the engine prefix, and the result decodes to the page that
     frame is showing. That prefix is reused for the new destination, so the
     popup is served by the same service worker and controller. */
  /* Proxied documents report a null window.frameElement, so the frame element
     is handed in by the bridge that installed this window. */
  function proxiedPopupUrl(destination, sourceWindow, sourceFrame) {
    var frame = sourceFrame || null;
    if (!frame) try { frame = sourceWindow && sourceWindow.frameElement; } catch (_) {}
    if (!frame || !frame.src) return "";
    var source;
    try { source = new URL(frame.src, location.href); } catch (_) { return ""; }
    if (source.origin !== location.origin) return "";
    var cut = source.href.lastIndexOf("/");
    if (cut <= source.origin.length) return "";
    var current = "";
    try { current = decodeURIComponent(source.href.slice(cut + 1)); } catch (_) { return ""; }
    if (!/^https?:\/\//i.test(current)) return "";
    return source.href.slice(0, cut + 1) + encodeURIComponent(destination);
  }

  function popupFeatures() {
    var width = Math.max(360, Math.min(520, (window.screen && window.screen.width ? window.screen.width : 1200) - 80));
    var height = Math.max(480, Math.min(720, (window.screen && window.screen.height ? window.screen.height : 900) - 120));
    return "popup=yes,width=" + width + ",height=" + height;
  }

  /* Assignment to window.opener only touches the popup's current document, so
     the link to the initiating frame is lost as soon as the provider navigates
     on to the app's redirect_uri (the callback is normally a new document). The
     popup's native opener is this shell, so anything the popup posts to its
     opener is forwarded to the frame that started the flow. Scramjet envelopes
     postMessage payloads with the sender's emulated origin; the envelope is
     forwarded untouched so the app still sees the provider's origin. */
  var popupRelays = [];
  function relayPopupMessages(popup, target) {
    if (!popup || !target) return;
    for (var i = popupRelays.length - 1; i >= 0; i -= 1) {
      if (popupRelays[i].popup === popup) {
        popupRelays[i].target = target;
        return;
      }
    }
    popupRelays.push({ popup: popup, target: target });
  }
  /* The engine has already rewritten the popup's postMessage into an envelope
     carrying the sender's emulated origin ($scramjet$origin/$scramjet$data).
     Re-posting that envelope would wrap it a second time and attribute it to
     the app's own origin, so a MessageEvent is built in the frame's realm and
     dispatched directly; the app's MessageEvent.origin trap then unwraps it
     exactly as it would a message posted by the popup itself. */
  function emulatedOrigin(popup) {
    /* The popup's address is the engine's proxied form of the page it shows;
       decode it so the app sees the provider's origin, not this host. */
    try {
      var href = String(popup.location.href || "").split("?")[0];
      var cut = href.lastIndexOf("/");
      if (cut > 0) {
        var decoded = decodeURIComponent(href.slice(cut + 1));
        if (/^https?:\/\//i.test(decoded)) return new URL(decoded).origin;
      }
    } catch (_) {}
    return location.origin;
  }
  function deliverToFrame(target, data, source, origin) {
    var payload = data;
    var senderOrigin = origin || location.origin;
    if (data && typeof data === "object" && "$scramjet$data" in data) {
      payload = data.$scramjet$data;
      if (typeof data.$scramjet$origin === "string") senderOrigin = data.$scramjet$origin;
    }
    try {
      var MessageEventCtor = target.MessageEvent || window.MessageEvent;
      target.dispatchEvent(new MessageEventCtor("message", {
        data: payload,
        origin: senderOrigin,
        source: source || null,
      }));
    } catch (_) {
      try { target.postMessage(payload, "*"); } catch (_) {}
    }
  }
  function installPopupRelay() {
    window.addEventListener("message", function (event) {
      for (var i = popupRelays.length - 1; i >= 0; i -= 1) {
        var entry = popupRelays[i];
        var closed = false;
        try { closed = entry.popup.closed; } catch (_) { closed = true; }
        if (closed) { popupRelays.splice(i, 1); continue; }
        if (event.source !== entry.popup) continue;
        deliverToFrame(entry.target, event.data, entry.popup, emulatedOrigin(entry.popup));
      }
    });
  }
  function openAuthWindow(destination, sourceWindow, sourceFrame) {
    var proxied = proxiedPopupUrl(destination, sourceWindow, sourceFrame);
    if (!proxied) return null;
    try {
      var opened = window.open(proxied, "_blank", popupFeatures()) || null;
      if (opened && sourceWindow && sourceWindow !== window) {
        /* OAuth pages call window.opener.postMessage; point it at the proxied
           page that started the flow rather than at the shell, and keep
           delivering to that page once the popup navigates. */
        try { opened.opener = sourceWindow; } catch (_) {}
        relayPopupMessages(opened, sourceWindow);
      }
      return opened;
    } catch (_) {
      return null;
    }
  }

  /* Page scripts inside a proxied frame reach window.open through Scramjet's
     membrane, which forwards it to the top-level shell with the real URL. The
     shell never sees which frame initiated it, so the bridge records the frame
     on every click and submit it forwards. */
  var recentFrame = null, recentFrameTimer = 0;
  function rememberFrame(frame) {
    if (!frame) return;
    recentFrame = frame;
    clearTimeout(recentFrameTimer);
    recentFrameTimer = setTimeout(function () { recentFrame = null; }, 2000);
  }
  var hostOpenGuard = false;
  function installHostOpen() {
    var nativeOpen = window.open;
    window.open = function (url, target, features) {
      try {
        var name = String(target || "_blank").toLowerCase();
        if (!hostOpenGuard && recentFrame && name !== "_self" && name !== "_parent" && name !== "_top") {
          var destination = validUrl(String(url || ""), location.href);
          if (destination && isAuthDestination(destination)) {
            hostOpenGuard = true;
            try {
              var authWindow = open(destination, recentFrame.contentWindow, new URL(destination).hostname, recentFrame);
              if (authWindow) return authWindow;
            } finally { hostOpenGuard = false; }
          }
        }
      } catch (_) {}
      return nativeOpen.apply(window, arguments);
    };
  }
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
  function open(url, sourceWindow, label, sourceFrame) {
    var destination = validUrl(url, sourceWindow && sourceWindow.location && sourceWindow.location.href);
    if (!destination) return null;
    if (isAuthDestination(destination)) {
      var authWindow = openAuthWindow(destination, sourceWindow, sourceFrame);
      if (authWindow) {
        if (root && !root.hidden) close();
        try { authWindow.focus(); } catch (_) {}
        return authWindow;
      }
    }
    if (!root || !stage) return null;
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
      console.error("Abyss popup proxy failed:", error);
    });
    return childWindow;
  }
  function installWindow(targetWindow, getBaseUrl, unrewriteUrl, sourceFrame) {
    if (!targetWindow || targetWindow.__abyssPopupBridgeInstalled) return;
    try { Object.defineProperty(targetWindow, "__abyssPopupBridgeInstalled", { value: true }); } catch (_) {}
    var nativeOpen = targetWindow.open;
    function route(raw, source) {
      if (raw == null || String(raw).trim() === "") return null;
      var base = "";
      try { base = typeof getBaseUrl === "function" ? getBaseUrl() : targetWindow.location.href; } catch (_) {}
      var candidate = "";
      try { candidate = new URL(String(raw || ""), base || targetWindow.location.href).href; } catch (_) { return null; }
      try {
        /* Only URLs served by this engine can be unrewritten; handing it a
           plain third-party URL makes the engine log "unexpected url". */
        if (typeof unrewriteUrl === "function" && candidate.indexOf(location.origin + "/") === 0)
          candidate = unrewriteUrl(candidate) || candidate;
      } catch (_) {}
      var destination = validUrl(candidate, base);
      if (!destination) return null;
      var host = targetWindow.parent;
      if (!host || !host.SlipstreamPopup) return null;
      return host.SlipstreamPopup.open(destination, source || targetWindow, new URL(destination).hostname, sourceFrame);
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
      var owningFrame = sourceFrame || targetWindow.frameElement;
      if (owningFrame && owningFrame.id === "proxy-popup-iframe") {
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
      targetWindow.document.addEventListener("click", function () { rememberFrame(sourceFrame); }, true);
      targetWindow.document.addEventListener("auxclick", function () { rememberFrame(sourceFrame); }, true);
      targetWindow.document.addEventListener("click", handleLink, true);
      targetWindow.document.addEventListener("auxclick", handleLink, true);
      targetWindow.document.addEventListener("submit", function (event) {
        rememberFrame(sourceFrame);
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
    if (!frame || frame.__abyssPopupLoadHook) return;
    frame.__abyssPopupLoadHook = true;
    frame.addEventListener("load", function () {
      try {
        if (frame.contentWindow && frame.contentWindow.location.href !== "about:blank")
          installWindow(frame.contentWindow, getBaseUrl, unrewriteUrl, frame);
      } catch (_) {}
    });
  }
  function init() {
    installHostOpen();
    installPopupRelay();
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