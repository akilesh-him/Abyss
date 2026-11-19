(function () {
  "use strict";

  var activeView = null;
  var minimizedButton = null;

  function clearMinimizedButton() {
    if (minimizedButton) minimizedButton.remove();
    minimizedButton = null;
  }

  function titleFor(view) {
    var heading = view.querySelector("h1");
    return heading ? heading.textContent.trim() : view.id.replace(/^v-/, "");
  }

  function addTitlebar(view) {
    var existing = view.querySelector(":scope > .windowed-titlebar");
    if (existing) {
      existing.querySelector(".windowed-title").textContent = titleFor(view);
      return existing;
    }

    var bar = document.createElement("header");
    bar.className = "windowed-titlebar";
    var title = document.createElement("strong");
    title.className = "windowed-title";
    title.textContent = titleFor(view);
    var controls = document.createElement("div");
    controls.className = "windowed-controls";
    [
      ["minimize", "Minimize window", "−"],
      ["maximize", "Maximize window", "□"],
      ["close", "Close window", "×"],
    ].forEach(function (control) {
      var button = document.createElement("button");
      button.type = "button";
      button.dataset.windowAction = control[0];
      button.setAttribute("aria-label", control[1]);
      if (control[0] === "maximize") button.setAttribute("aria-pressed", "false");
      button.textContent = control[2];
      controls.append(button);
    });
    bar.append(title, controls);
    view.prepend(bar);
    return bar;
  }

  function beginDrag(view, bar) {
    bar.addEventListener("pointerdown", function (event) {
      if (event.target.closest("button") || event.button !== 0 || view.classList.contains("windowed-maximized")) return;
      var rect = view.getBoundingClientRect();
      var startX = event.clientX;
      var startY = event.clientY;
      var left = rect.left;
      var top = rect.top;
      bar.setPointerCapture(event.pointerId);
      function move(pointerEvent) {
        var maxLeft = Math.max(0, window.innerWidth - 180);
        var maxTop = Math.max(0, window.innerHeight - 80);
        view.style.setProperty("--window-left", Math.min(maxLeft, Math.max(0, left + pointerEvent.clientX - startX)) + "px");
        view.style.setProperty("--window-top", Math.min(maxTop, Math.max(0, top + pointerEvent.clientY - startY)) + "px");
      }
      function finish() {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", finish);
        bar.removeEventListener("pointercancel", finish);
      }
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", finish, { once: true });
      bar.addEventListener("pointercancel", finish, { once: true });
    });
  }

  function bindControls(view, bar) {
    bar.addEventListener("click", function (event) {
      var action = event.target.closest("[data-window-action]");
      if (!action) return;
      if (action.dataset.windowAction === "minimize") {
        view.hidden = true;
        clearMinimizedButton();
        minimizedButton = document.createElement("button");
        minimizedButton.type = "button";
        minimizedButton.className = "windowed-restore";
        minimizedButton.textContent = titleFor(view);
        minimizedButton.setAttribute("aria-label", "Restore " + titleFor(view));
        minimizedButton.addEventListener("click", function () {
          view.hidden = false;
          minimizedButton.remove();
          minimizedButton = null;
        });
        var taskbar = document.querySelector(".os-taskbar");
        if (taskbar) taskbar.append(minimizedButton);
      } else if (action.dataset.windowAction === "maximize") {
        view.classList.toggle("windowed-maximized");
        action.setAttribute("aria-pressed", String(view.classList.contains("windowed-maximized")));
      } else if (action.dataset.windowAction === "close") {
        location.hash = "home";
      }
    });
  }

  function updateWindow(event) {
    if (!window.UBG || window.UBG.settings.layout !== "windowed") return;
    var id = event && event.detail && event.detail.view;
    var view = id ? document.getElementById(id) : document.querySelector(".view:not([hidden])");
    if (!view || !view.classList.contains("view")) return;
    clearMinimizedButton();
    if (activeView && activeView !== view) activeView.classList.remove("windowed-maximized");
    activeView = view;
    var titlebar = addTitlebar(view);
    if (!titlebar.dataset.windowBound) {
      titlebar.dataset.windowBound = "true";
      beginDrag(view, titlebar);
      bindControls(view, titlebar);
    }
    view.hidden = false;
    view.classList.remove("windowed-minimized");
  }

  window.addEventListener("slipstreamnavigate", updateWindow);
  window.addEventListener("ubglayout", function () {
    if (window.UBG && window.UBG.settings.layout === "windowed") updateWindow();
    else {
      clearMinimizedButton();
      if (activeView) {
        activeView.hidden = false;
        activeView.classList.remove("windowed-maximized");
      }
    }
  });
  document.addEventListener("DOMContentLoaded", function () {
    if (window.UBG && window.UBG.settings.layout === "windowed") updateWindow();
  });
})();
