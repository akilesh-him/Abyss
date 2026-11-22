(function () {
  "use strict";

  var windows = {};
  var activeZ = 200;
  var activeId = null;

  function isOS() {
    return document.body.getAttribute("data-layout") === "os";
  }

  /* The desktop bar renders one workspace dot per window and shows the focused
     window's title, so every structural change is announced once. */
  function announce() {
    document.dispatchEvent(new CustomEvent("oswindowschange", { detail: { windows: list(), active: activeId } }));
  }

  function list() {
    return Object.keys(windows).map(function (id) {
      return { id: id, title: windows[id].title || id };
    });
  }

  function createWindow(id, title, viewId) {
    if (windows[id]) {
      focusWindow(id);
      windows[id].element.hidden = false;
      return windows[id];
    }

    var win = document.createElement("div");
    win.className = "os-window";
    win.style.top = (70 + Object.keys(windows).length * 25) + "px";
    win.style.left = (90 + Object.keys(windows).length * 35) + "px";

    var titlebar = document.createElement("div");
    titlebar.className = "os-window-titlebar";
    titlebar.innerHTML = `
      <div class="os-window-controls">
        <button type="button" class="os-win-btn close" aria-label="Close">×</button>
        <button type="button" class="os-win-btn minimize" aria-label="Minimize">–</button>
        <button type="button" class="os-win-btn maximize" aria-label="Maximize">+</button>
      </div>
      <div class="os-window-title"><span>${title}</span></div>
      <div style="width: 50px;"></div>
    `;

    var body = document.createElement("div");
    body.className = "os-window-body";

    var sourceView = document.getElementById(viewId);
    if (sourceView) {
      body.appendChild(sourceView);
      sourceView.hidden = false;
    }

    win.appendChild(titlebar);
    win.appendChild(body);
    document.body.appendChild(win);

    var windowObj = { id: id, title: title, element: win, body: body, sourceView: sourceView, viewId: viewId };
    windows[id] = windowObj;

    // Draggable. The document listeners only live for the duration of a drag
    // so opening several windows does not stack permanent handlers.
    function onMove(e) {
      win.style.left = Math.max(0, initialX + (e.clientX - startX)) + "px";
      win.style.top = Math.max(0, initialY + (e.clientY - startY)) + "px";
    }

    function onUp() {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    }

    var startX, startY, initialX, initialY;
    titlebar.addEventListener("mousedown", function (e) {
      if (e.target.closest("button")) return;
      startX = e.clientX;
      startY = e.clientY;
      initialX = win.offsetLeft;
      initialY = win.offsetTop;
      focusWindow(id);
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
      e.preventDefault();
    });

    win.addEventListener("mousedown", function () {
      focusWindow(id);
    });

    titlebar.querySelector(".close").onclick = function () {
      win.hidden = true;
      if (sourceView) {
        sourceView.hidden = true;
        document.getElementById("app").appendChild(sourceView);
      }
      delete windows[id];
      win.remove();
      if (activeId === id) activeId = null;
      announce();
    };

    titlebar.querySelector(".maximize").onclick = function () {
      if (win.classList.contains("maximized")) {
        win.classList.remove("maximized");
        win.style.width = "min(920px, calc(100vw - 80px))";
        win.style.height = "min(640px, calc(100vh - 160px))";
      } else {
        win.classList.add("maximized");
        win.style.top = "12px";
        win.style.left = "12px";
        win.style.width = "calc(100vw - 24px)";
        win.style.height = "calc(100vh - 90px)";
      }
    };

    titlebar.querySelector(".minimize").onclick = function () {
      win.hidden = true;
    };

    focusWindow(id);
    // Route the view's address bar hash to the app shell so the window, the
    // dock highlight and the site state all agree on what is open.
    if (typeof window.showView === "function") window.showView(viewId);
    announce();
    return windowObj;
  }

  function focusWindow(id) {
    activeZ++;
    if (windows[id]) {
      windows[id].element.style.zIndex = String(activeZ);
      windows[id].element.hidden = false;
      activeId = id;
      announce();
    }
  }

  window.OSWindows = {
    list: list,
    active: function () { return activeId; },
    focus: focusWindow,
    open: createWindow,
    close: function (id) {
      if (!windows[id]) return;
      windows[id].element.querySelector(".close").click();
    },
  };

  document.addEventListener("click", function (e) {
    if (!isOS()) return;
    var link = e.target.closest(".os-taskbar-app, .os-pinned a, .os-start-menu a, .os-icon");
    if (!link) return;
    var href = link.getAttribute("href") || "";
    if (href.startsWith("#")) {
      e.preventDefault();
      var viewMap = {
        "#games": { id: "games", title: "Games Arcade", viewId: "v-games" },
        "#apps": { id: "apps", title: "Web Apps", viewId: "v-apps" },
        "#browser": { id: "browser", title: "Abyss Browser", viewId: "v-browser" },
        "#movies": { id: "movies", title: "Movies & Media", viewId: "v-movies" },
        "#chat": { id: "chat", title: "Community Chat", viewId: "v-chat" },
        "#ai": { id: "ai", title: "AI Studio", viewId: "v-ai" },
        "#settings": { id: "settings", title: "Settings", viewId: "v-settings" }
      };
      var target = viewMap[href];
      if (target) {
        createWindow(target.id, target.title, target.viewId);
        var startMenu = document.getElementById("os-start-menu");
        if (startMenu) startMenu.hidden = true;
      } else {
        // Routes without a window (Home, Music, Account…) are pages, but the
        // default was already prevented above, so the link went nowhere and
        // Home could not leave Settings. Hand the route back to the shell.
        location.hash = href.slice(1);
      }
    }
  });
})();
