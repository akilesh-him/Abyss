(function () {
  "use strict";

  var windows = {};
  var activeZ = 200;

  function isOS() {
    return document.body.getAttribute("data-layout") === "os";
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

    var windowObj = { id: id, element: win, body: body, sourceView: sourceView, viewId: viewId };
    windows[id] = windowObj;

    // Draggable
    var isDragging = false, startX, startY, initialX, initialY;
    titlebar.addEventListener("mousedown", function (e) {
      if (e.target.closest("button")) return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      initialX = win.offsetLeft;
      initialY = win.offsetTop;
      focusWindow(id);
      e.preventDefault();
    });

    document.addEventListener("mousemove", function (e) {
      if (!isDragging) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      win.style.left = Math.max(0, initialX + dx) + "px";
      win.style.top = Math.max(0, initialY + dy) + "px";
    });

    document.addEventListener("mouseup", function () {
      isDragging = false;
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
    return windowObj;
  }

  function focusWindow(id) {
    activeZ++;
    if (windows[id]) {
      windows[id].element.style.zIndex = String(activeZ);
    }
  }

  document.addEventListener("click", function (e) {
    if (!isOS()) return;
    var link = e.target.closest(".os-taskbar-app, .os-pinned a, .os-start-menu a");
    if (!link) return;
    var href = link.getAttribute("href") || "";
    if (href.startsWith("#")) {
      e.preventDefault();
      var viewMap = {
        "#games": { id: "games", title: "Games Arcade", viewId: "v-games" },
        "#apps": { id: "apps", title: "Web Apps", viewId: "v-apps" },
        "#browser": { id: "browser", title: "Tardigrade Browser", viewId: "v-browser" },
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
      }
    }
  });
})();
