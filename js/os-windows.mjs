/* Desktop window manager for the "Windows desktop" layout.
 *
 * Windows are draggable, resizable from every edge, snap to the screen halves
 * when dragged to a side, remember their geometry per app, and get a button in
 * the taskbar that can focus, minimize or restore them.
 */
(function () {
  "use strict";

  var windows = {};
  var activeZ = 200;
  var activeId = null;
  var taskList = null;
  var STORE_KEY = "os_window_geometry";

  function isOS() {
    return document.body.getAttribute("data-layout") === "os";
  }

  function readStore() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function writeStore(patch) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign(readStore(), patch)));
    } catch {}
  }

  /* The desktop bar renders one workspace dot per window and shows the focused
     window's title, so every structural change is announced once. */
  function announce() {
    document.dispatchEvent(new CustomEvent("oswindowschange", { detail: { windows: list(), active: activeId } }));
    renderTasks();
  }

  function list() {
    return Object.keys(windows).map(function (id) {
      return { id: id, title: windows[id].title || id, minimized: !!windows[id].minimized, app: windows[id].app || id };
    });
  }

  function ensureTaskList() {
    if (taskList && document.body.contains(taskList)) return taskList;
    var bar = document.getElementById("os-taskbar");
    if (!bar) return null;
    taskList = document.createElement("div");
    taskList.className = "os-running";
    taskList.id = "os-running-tasks";
    taskList.setAttribute("aria-label", "Open windows");
    var clock = bar.querySelector(".os-clock");
    bar.insertBefore(taskList, clock || null);
    return taskList;
  }

  function renderTasks() {
    var host = ensureTaskList();
    if (!host) return;
    host.textContent = "";
    list().forEach(function (entry) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "os-running-task";
      button.dataset.windowId = entry.id;
      button.title = entry.title;
      button.setAttribute("aria-pressed", String(activeId === entry.id && !entry.minimized));
      button.innerHTML =
        '<span class="os-running-dot" aria-hidden="true"></span><span class="os-running-label"></span>';
      button.querySelector(".os-running-label").textContent = entry.title;
      button.addEventListener("click", function () {
        var win = windows[entry.id];
        if (!win) return;
        if (win.minimized) {
          win.minimized = false;
          win.element.hidden = false;
          focusWindow(entry.id);
        } else if (activeId === entry.id) {
          minimizeWindow(entry.id);
        } else {
          focusWindow(entry.id);
        }
      });
      host.append(button);
    });
    host.hidden = !list().length;
  }

  function saveGeometry(id) {
    var win = windows[id];
    if (!win) return;
    var el = win.element;
    var patch = {};
    patch[id] = {
      left: el.offsetLeft,
      top: el.offsetTop,
      width: el.offsetWidth,
      height: el.offsetHeight,
      maximized: el.classList.contains("maximized"),
    };
    writeStore(patch);
  }

  function applyGeometry(id, el) {
    var saved = readStore()[id];
    if (!saved) return;
    if (saved.maximized) {
      maximize(id);
      return;
    }
    if (typeof saved.left === "number") el.style.left = saved.left + "px";
    if (typeof saved.top === "number") el.style.top = saved.top + "px";
    if (typeof saved.width === "number") el.style.width = saved.width + "px";
    if (typeof saved.height === "number") el.style.height = saved.height + "px";
  }

  function maximize(id) {
    var win = windows[id];
    if (!win) return;
    var el = win.element;
    if (el.classList.contains("maximized")) return;
    win.restore = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
    el.classList.add("maximized");
    el.style.top = "12px";
    el.style.left = "12px";
    el.style.width = "calc(100vw - 24px)";
    el.style.height = "calc(100vh - 96px)";
    saveGeometry(id);
  }

  function unmaximize(id) {
    var win = windows[id];
    if (!win) return;
    var el = win.element;
    if (!el.classList.contains("maximized")) return;
    el.classList.remove("maximized", "snap-left", "snap-right");
    var restore = win.restore || {};
    el.style.left = (restore.left ?? 90) + "px";
    el.style.top = (restore.top ?? 70) + "px";
    el.style.width = restore.width ? restore.width + "px" : "min(1000px, calc(100vw - 160px))";
    el.style.height = restore.height ? restore.height + "px" : "min(680px, calc(100vh - 200px))";
    saveGeometry(id);
  }

  function minimizeWindow(id) {
    var win = windows[id];
    if (!win) return;
    win.minimized = true;
    win.element.hidden = true;
    if (activeId === id) activeId = null;
    announce();
  }

  function focusWindow(id) {
    if (!windows[id]) return;
    activeZ++;
    windows[id].element.style.zIndex = String(activeZ);
    windows[id].element.hidden = false;
    windows[id].minimized = false;
    activeId = id;
    announce();
  }

  function buildFrame(id, title, app) {
    var win = document.createElement("div");
    win.className = "os-window";
    win.dataset.windowId = id;
    win.style.top = 70 + Object.keys(windows).length * 25 + "px";
    win.style.left = 90 + Object.keys(windows).length * 35 + "px";

    var titlebar = document.createElement("div");
    titlebar.className = "os-window-titlebar";
    titlebar.innerHTML =
      '<div class="os-window-controls">' +
      '<button type="button" class="os-win-btn close" aria-label="Close">×</button>' +
      '<button type="button" class="os-win-btn minimize" aria-label="Minimize">–</button>' +
      '<button type="button" class="os-win-btn maximize" aria-label="Maximize">+</button>' +
      "</div>" +
      '<div class="os-window-title"><span></span></div>' +
      '<div class="os-window-app"></div>';
    titlebar.querySelector(".os-window-title span").textContent = title;
    titlebar.querySelector(".os-window-app").textContent = app ? app.name || "" : "";

    var body = document.createElement("div");
    body.className = "os-window-body";

    win.append(titlebar, body);
    ["n", "s", "e", "w", "ne", "nw", "se", "sw"].forEach(function (direction) {
      var handle = document.createElement("i");
      handle.className = "os-resize os-resize-" + direction;
      handle.dataset.direction = direction;
      win.append(handle);
    });

    return { win: win, titlebar: titlebar, body: body };
  }

  function wireFrame(id, win, titlebar, body) {
    function onMove(e) {
      win.style.left = Math.max(-win.offsetWidth + 80, initialX + (e.clientX - startX)) + "px";
      win.style.top = Math.max(0, initialY + (e.clientY - startY)) + "px";
    }

    function onUp(e) {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      var edge = 18;
      if (e.clientY <= edge) {
        maximize(id);
      } else if (e.clientX <= edge) {
        snap(id, "left");
      } else if (e.clientX >= window.innerWidth - edge) {
        snap(id, "right");
      } else {
        saveGeometry(id);
      }
    }

    var startX, startY, initialX, initialY;
    titlebar.addEventListener("mousedown", function (e) {
      if (e.target.closest("button")) return;
      if (win.classList.contains("maximized") || win.classList.contains("snap-left") || win.classList.contains("snap-right")) return;
      startX = e.clientX;
      startY = e.clientY;
      initialX = win.offsetLeft;
      initialY = win.offsetTop;
      focusWindow(id);
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
      e.preventDefault();
    });

    titlebar.addEventListener("dblclick", function (e) {
      if (e.target.closest("button")) return;
      if (win.classList.contains("maximized")) unmaximize(id);
      else maximize(id);
    });

    win.addEventListener("mousedown", function () {
      if (activeId !== id) focusWindow(id);
    });

    /* Edge/corner resizing. */
    win.querySelectorAll(".os-resize").forEach(function (handle) {
      handle.addEventListener("mousedown", function (e) {
        e.preventDefault();
        e.stopPropagation();
        focusWindow(id);
        var direction = handle.dataset.direction;
        var start = { x: e.clientX, y: e.clientY, left: win.offsetLeft, top: win.offsetTop, width: win.offsetWidth, height: win.offsetHeight };
        function move(event) {
          var dx = event.clientX - start.x;
          var dy = event.clientY - start.y;
          if (direction.includes("e")) win.style.width = Math.max(340, start.width + dx) + "px";
          if (direction.includes("s")) win.style.height = Math.max(220, start.height + dy) + "px";
          if (direction.includes("w")) {
            var width = Math.max(340, start.width - dx);
            win.style.width = width + "px";
            win.style.left = start.left + (start.width - width) + "px";
          }
          if (direction.includes("n")) {
            var height = Math.max(220, start.height - dy);
            win.style.height = height + "px";
            win.style.top = Math.max(0, start.top + (start.height - height)) + "px";
          }
        }
        function up() {
          document.removeEventListener("mousemove", move);
          document.removeEventListener("mouseup", up);
          saveGeometry(id);
        }
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", up);
      });
    });

    titlebar.querySelector(".close").onclick = function () {
      closeWindow(id);
    };
    titlebar.querySelector(".maximize").onclick = function () {
      if (win.classList.contains("maximized")) unmaximize(id);
      else maximize(id);
    };
    titlebar.querySelector(".minimize").onclick = function () {
      minimizeWindow(id);
    };
  }

  function snap(id, side) {
    var win = windows[id];
    if (!win) return;
    var el = win.element;
    if (!el.classList.contains("maximized")) {
      win.restore = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
    }
    el.classList.remove("maximized");
    el.classList.toggle("snap-left", side === "left");
    el.classList.toggle("snap-right", side === "right");
    el.style.top = "58px";
    el.style.height = "calc(100vh - 150px)";
    el.style.left = side === "left" ? "8px" : "calc(50% + 4px)";
    el.style.width = "calc(50% - 12px)";
    saveGeometry(id);
  }

  function closeWindow(id) {
    var win = windows[id];
    if (!win) return;
    win.element.hidden = true;
    if (win.sourceView) {
      win.sourceView.hidden = true;
      document.getElementById("app").appendChild(win.sourceView);
    }
    delete windows[id];
    try {
      win.element.dispatchEvent(new Event("oswindowclosed"));
    } catch {}
    win.element.remove();
    if (activeId === id) activeId = null;
    announce();
  }

  function createWindow(id, title, viewId) {
    if (windows[id]) {
      focusWindow(id);
      return windows[id];
    }
    var sourceView = document.getElementById(viewId);
    var frame = buildFrame(id, title, null);
    windows[id] = { id: id, title: title, element: frame.win, body: frame.body, sourceView: sourceView, viewId: viewId, app: null };
    document.body.appendChild(frame.win);
    if (sourceView) {
      frame.body.appendChild(sourceView);
      sourceView.hidden = false;
    }
    wireFrame(id, frame.win, frame.titlebar, frame.body);
    applyGeometry(id, frame.win);
    focusWindow(id);
    if (typeof window.showView === "function") window.showView(viewId);
    announce();
    return windows[id];
  }

  function openCustom(id, title, app, build) {
    if (windows[id]) {
      focusWindow(id);
      return windows[id];
    }
    var frame = buildFrame(id, title, app);
    windows[id] = { id: id, title: title, element: frame.win, body: frame.body, sourceView: null, viewId: null, app: app };
    document.body.appendChild(frame.win);
    wireFrame(id, frame.win, frame.titlebar, frame.body);
    try {
      build(frame.body, {
        setTitle: function (next) {
          windows[id].title = next;
          frame.titlebar.querySelector(".os-window-title span").textContent = next;
          announce();
        },
        close: function () { closeWindow(id); },
        window: frame.win,
      });
    } catch (error) {
      frame.body.textContent = "This app failed to start: " + (error && error.message ? error.message : error);
    }
    applyGeometry(id, frame.win);
    focusWindow(id);
    announce();
    return windows[id];
  }

  window.OSWindows = {
    list: list,
    active: function () { return activeId; },
    focus: focusWindow,
    open: createWindow,
    openCustom: openCustom,
    close: function (id) { closeWindow(id); },
    minimize: minimizeWindow,
    maximize: maximize,
    restore: unmaximize,
    windows: function () { return windows; },
  };

  document.addEventListener("keydown", function (e) {
    if (!isOS() || !activeId) return;
    if (e.key === "F4" && (e.ctrlKey || e.altKey)) {
      e.preventDefault();
      closeWindow(activeId);
    }
  });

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
        location.hash = href.slice(1);
      }
    }
  });
})();
