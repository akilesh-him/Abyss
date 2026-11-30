import { motionReduced, mountEffectsSetting } from "../shared/ui-preferences.mjs";
import { mountHomeMotion } from "../shared/home-motion.mjs";
import { createWorkspaceStore } from "../shared/workspace-state.mjs";
(function () {
  "use strict";

  // Route taskbar persistence through AbyssEnv's safe store so file://, data:
  // and about:blank fall back to memory instead of throwing a SecurityError.
  var store = function () { return (window.AbyssEnv && window.AbyssEnv.storage) || window.localStorage; };
  var U = window.UBGUI;

  mountEffectsSetting(document.getElementById("toggle-effects"));
  mountHomeMotion(document.getElementById("hero"));

  var paths = {
    home: '<path d="m3 10 9-7 9 7v10H15v-7H9v7H3z"/>',
    games:
      '<path d="M7 6h10c3 0 4 3 4 7s-1 5-3 4l-3-2H9l-3 2c-2 1-3-1-3-4s1-7 4-7Z"/><path d="M6 11h5m-2.5-2.5v5m7-3h.1m2 2h.1"/>',
    apps: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    geforce: '<path d="M4 4h16v12H4z"/><path d="M8 20h8m-4-4v4"/>',
    browser:
      '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/>',
    links:
      '<path d="m10 13 4-4m-6 6-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 3 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/>',
    ai: '<path d="M4 4h16v13H10l-6 4V4Z"/><path d="M8 9h8m-8 4h5"/>',
    movies: '<path d="M4 4h16v16H4z"/><path d="M4 8h16M8 4v4m8-4v4M8 8v12m8-12v12"/>',
    runner:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 15.5 10 12l2.5 2.5L16 9l2 3"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    music:
      '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    vm: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6m-3-4v4"/>',
  };
  var navNames = { ai: "AI", vm: "Cloud Desktop" };
  var navShortLabels = { vm: "Desktop" };

  document.querySelectorAll(".topnav a").forEach(function (link) {
    var navKey = link.dataset.nav;
    var label = navNames[navKey] || link.textContent.trim();
    link.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      (paths[navKey] || '') +
      "</svg><span>" +
      (navShortLabels[navKey] || label) +
      "</span>";
    link.setAttribute("aria-label", label);
  });

  var search = document.getElementById("top-search");
  var searchButton = document.getElementById("dock-search");
  searchButton.onclick = function () {
    search.hidden = !search.hidden;
    searchButton.setAttribute("aria-expanded", String(!search.hidden));
    if (!search.hidden) document.getElementById("search-input").focus();
  };

  function moveSelection() {
    var selected = document.querySelector(".topnav a.on");
    var nav = document.getElementById("topnav");
    var old = nav.querySelector(".dock-selection");
    if (!old) {
      old = document.createElement("i");
      old.className = "dock-selection";
      old.setAttribute("aria-hidden", "true");
      nav.prepend(old);
    }
    old.hidden = !selected;
    if (selected) {
      old.style.transform = "translateX(" + selected.offsetLeft + "px)";
      old.style.width = selected.offsetWidth + "px";
    }
  }

  window.addEventListener("slipstreamnavigate", function (event) {
    requestAnimationFrame(moveSelection);
    var section = document.getElementById(event.detail.view);
    if (section && !motionReduced()) {
      section.animate(
        [
          { opacity: 0.6, transform: "translateY(8px) scale(.992)" },
          { opacity: 1, transform: "translateY(0) scale(1)" },
        ],
        { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
  });
  window.addEventListener("resize", moveSelection);
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", moveSelection);
  else moveSelection();

  var startButton = document.getElementById("os-start-button");
  var startMenu = document.getElementById("os-start-menu");
  var resumeButton = document.getElementById("os-resume-workspace");
  var workspaceStatus = document.getElementById("os-workspace-status");
  var workspaceStore = createWorkspaceStore({
    getItem: function (key) { var E = window.AbyssEnv; return E ? E.storage.getItem(key) : window.localStorage.getItem(key); },
    setItem: function (key, value) { var E = window.AbyssEnv; if (E) return E.storage.setItem(key, value); return window.localStorage.setItem(key, value); },
  });

  var startMenuCloseTimer = null;

  function finishStartMenuClose() {
    if (!startMenu.classList.contains("is-closing")) return;
    startMenu.classList.remove("is-closing");
    startMenu.hidden = true;
  }

  startMenu.addEventListener("animationend", finishStartMenuClose);

  function setStartMenu(open) {
    clearTimeout(startMenuCloseTimer);
    startMenu.classList.remove("is-closing");
    if (open) {
      startMenu.hidden = false;
      startButton.setAttribute("aria-expanded", "true");
      document.getElementById("os-start-search-input").focus();
      return;
    }
    startButton.setAttribute("aria-expanded", "false");
    if (startMenu.hidden) return;
    // launcher/Wrapper.qml animates offsetScale back to 1 (Anim {}, 500ms)
    // before the sheet stops being visible.
    startMenu.classList.add("is-closing");
    startMenuCloseTimer = setTimeout(finishStartMenuClose, 540);
  }

  function updateWorkspaceStatus() {
    try {
      var saved = workspaceStore.load();
      resumeButton.disabled = !saved;
      workspaceStatus.textContent = saved
        ? "Saved on this device" + (saved.savedAt ? " · " + new Date(saved.savedAt).toLocaleString() : "")
        : "Save what you’re doing and pick it up later on this device.";
    } catch (error) {
      resumeButton.disabled = true;
      workspaceStatus.textContent = "Saved workspaces are unavailable in this browser.";
      console.error("Could not read the saved workspace:", error);
    }
  }

  startButton.addEventListener("click", function () {
    // While the sheet is sliding out it is still visible, so a second press
    // should not re-open it from halfway.
    if (startMenu.classList.contains("is-closing")) return;
    setStartMenu(startMenu.hidden);
  });
  document.addEventListener("click", function (event) {
    if (!event.target.closest("#os-start-menu,#os-start-button")) setStartMenu(false);
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !startMenu.hidden) {
      setStartMenu(false);
      startButton.focus();
    }
  });
  startMenu.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () { setStartMenu(false); });
  });
  document.getElementById("os-start-search").addEventListener("submit", function (event) {
    event.preventDefault();
    var query = document.getElementById("os-start-search-input").value.trim();
    if (!query) return;
    setStartMenu(false);
    location.hash = "search/" + encodeURIComponent(query);
  });
  document.getElementById("os-save-workspace").addEventListener("click", function () {
    var gameId = window.UBGGames && window.UBGGames.activeGameId();
    var currentRoute = location.hash || "#home";
    var route = gameId ? "#games" : currentRoute;
    var address = route === "#browser" && document.getElementById("browser-address");
    try {
      workspaceStore.save({
        route: route,
        gameId: gameId || "",
        browserUrl: address ? address.value : "",
      });
      U.toast("Workspace saved on this device");
      updateWorkspaceStatus();
    } catch (error) {
      console.error("Could not save the workspace:", error);
      U.toast(error.message || "Could not save this workspace");
    }
  });
  resumeButton.addEventListener("click", function () {
    var saved;
    try {
      saved = workspaceStore.load();
    } catch (error) {
      console.error("Could not load the saved workspace:", error);
      U.toast("Could not load the saved workspace");
      return;
    }
    if (!saved) {
      updateWorkspaceStatus();
      U.toast("There is no saved workspace on this device");
      return;
    }
    setStartMenu(false);
    if (saved.gameId) {
      location.hash = saved.route;
      window.UBGGames.play(saved.gameId);
    } else if (saved.route === "#browser" && saved.browserUrl) {
      window.SlipstreamBrowser.go(saved.browserUrl);
    } else {
      location.hash = saved.route;
    }
    U.toast("Workspace resumed");
  });
  function updateClock() {
    var now = new Date();
    var clockEl = document.getElementById("os-clock");
    if (!clockEl) return;
    // The desktop clock is painted by os-caelestia.mjs (hour, colon, minute and
    // the month/day column are separate nodes), so this only fills the old
    // single-line clock on the other layouts.
    if (document.getElementById("os-clock-hour")) return;
    var time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    var date = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
    var timeEl = clockEl.querySelector(".os-clock-time");
    var dateEl = clockEl.querySelector(".os-clock-date");
    if (timeEl && dateEl) {
      timeEl.textContent = time;
      dateEl.textContent = date;
    } else {
      clockEl.textContent = time + "\n" + date;
    }
  }
  updateClock();
  setInterval(function () {
    updateClock();
  }, 15000);

  function updateDesktopWidgets() {
    var now = new Date();
    var timeEl = document.getElementById("os-desktop-time");
    var dateEl = document.getElementById("os-desktop-date");
    if (timeEl) timeEl.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (dateEl) dateEl.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  }
  updateDesktopWidgets();
  setInterval(updateDesktopWidgets, 10000);

  var weatherForm = document.getElementById("os-weather-form");
  var weatherInput = document.getElementById("os-weather-input");
  var weatherResult = document.getElementById("os-weather-result");
  var cityLabel = document.getElementById("os-weather-city-label");

  async function fetchWeather(city) {
    try {
      weatherResult.hidden = false;
      weatherResult.textContent = "Loading weather…";
      var geoRes = await fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(city) + "&count=1");
      var geoData = await geoRes.json();
      if (!geoData.results || !geoData.results.length) {
        weatherResult.textContent = "City not found.";
        return;
      }
      var loc = geoData.results[0];
      cityLabel.textContent = loc.name + (loc.country ? ", " + loc.country : "");
      var wxRes = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + loc.latitude + "&longitude=" + loc.longitude + "&current=temperature_2m,relative_humidity_2m");
      var wxData = await wxRes.json();
      var temp = wxData.current.temperature_2m;
      var unit = wxData.current_units?.temperature_2m || "°C";
      weatherResult.textContent = "Temperature: " + temp + " " + unit;
      store().setItem("abyss_weather_city", loc.name);
    } catch {
      weatherResult.textContent = "Could not fetch weather.";
    }
  }

  if (weatherForm) {
    weatherForm.onsubmit = function (e) {
      e.preventDefault();
      var val = (weatherInput.value || "").trim();
      if (val) fetchWeather(val);
    };
  }
  var gpsBtn = document.getElementById("os-weather-gps");
  if (gpsBtn) {
    gpsBtn.onclick = function () {
      if (!navigator.geolocation) return U.toast("Geolocation not supported");
      U.toast("Locating…");
      navigator.geolocation.getCurrentPosition(async function (pos) {
        try {
          var lat = pos.coords.latitude, lon = pos.coords.longitude;
          var res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&current=temperature_2m");
          var data = await res.json();
          cityLabel.textContent = "Current Location";
          weatherResult.hidden = false;
          weatherResult.textContent = "Temperature: " + data.current.temperature_2m + " " + (data.current_units?.temperature_2m || "°C");
        } catch {
          U.toast("Could not fetch weather for coordinates");
        }
      }, function () {
        U.toast("Location access denied");
      });
    };
  }
  var savedCity = store().getItem("abyss_weather_city");
  if (savedCity) {
    cityLabel.textContent = savedCity;
    fetchWeather(savedCity);
  }

  updateWorkspaceStatus();
})();
