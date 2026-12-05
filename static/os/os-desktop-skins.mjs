

const STORAGE_KEY = "abyss.desktop";
const ROOT = document.body;

export const SKINS = {
  kde: "KDE Plasma",
  gnome: "GNOME",
  cosmic: "COSMIC",
  xfce: "Xfce",
  cinnamon: "Cinnamon",
  budgie: "Budgie",
  mate: "MATE",
  lxqt: "LXQt",
  deepin: "Deepin",
  enlightenment: "Enlightenment",
  lxde: "LXDE",
  hyprland: "Hyprland",
  niri: "niri",
  sway: "Sway",
  labwc: "labwc",
  i3: "i3",
  bspwm: "bspwm",
  awesome: "awesome",
  qtile: "Qtile",
  xmonad: "xmonad",
};

const BARS = {
  kde: "bottom",
  gnome: "top",
  cosmic: "top",
  xfce: "top",
  cinnamon: "bottom",
  budgie: "top",
  mate: "top",
  lxqt: "bottom",
  deepin: "bottom",
  enlightenment: "bottom",
  lxde: "bottom",
  hyprland: "pill",
  niri: "pill",
  sway: "top",
  labwc: "top",
  i3: "bottom",
  bspwm: "top",
  awesome: "top",
  qtile: "bottom",
  xmonad: "top",
};

const SHELLS_UI = {
  gnome: "bar",
  cosmic: "bar",
  budgie: "bar",
  kde: "panel",
  xfce: "panel",
  cinnamon: "panel",
  mate: "panel",
  lxqt: "panel",
  lxde: "panel",
  enlightenment: "panel",
  deepin: "dock",
  hyprland: "tiling",
  niri: "tiling",
  sway: "tiling",
  labwc: "tiling",
  i3: "tiling",
  bspwm: "tiling",
  awesome: "tiling",
  qtile: "tiling",
  xmonad: "tiling",
};

function placeClock(shell) {
  const extras = document.getElementById("os-dock-extras");
  const bar = document.getElementById("os-taskbar");
  if (!extras || !bar) return;
  if (shell) {
    if (extras.parentElement !== bar) {
      bar.insertBefore(extras, bar.querySelector(".os-rail-bottom"));
    }
  } else if (extras.parentElement === bar) {
    bar.after(extras);
  }
}

export function currentDesktop() {
  return ROOT ? ROOT.dataset.desktop || null : null;
}

export function applyDesktop(id, { remember = true, announce = true } = {}) {
  const skin = id && SKINS[id] ? id : null;

  if (!ROOT) return null;
  if (skin) ROOT.dataset.desktop = skin;
  else delete ROOT.dataset.desktop;

  if (skin && BARS[skin]) ROOT.dataset.desktopBar = BARS[skin];
  else delete ROOT.dataset.desktopBar;

  const shell = skin ? SHELLS_UI[skin] || "" : "";
  if (shell) ROOT.dataset.desktopShell = shell;
  else delete ROOT.dataset.desktopShell;
  placeClock(shell);

  if (remember) {
    try {
      if (skin) localStorage.setItem(STORAGE_KEY, skin);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {

    }
  }

  if (announce && skin) {
    const toast = window.UBGUI && window.UBGUI.toast;
    if (typeof toast === "function") {
      toast(`Desktop switched to ${SKINS[skin]}`, { duration: 3800 });
    }
  }

  window.dispatchEvent(
    new CustomEvent("abyss-desktop-skin", { detail: { desktop: skin, name: skin ? SKINS[skin] : null } }),
  );
  return skin;
}

export function resetDesktop(options = {}) {
  return applyDesktop(null, options);
}

function boot() {
  let stored = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }
  if (stored && SKINS[stored]) applyDesktop(stored, { remember: false, announce: false });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

const api = { SKINS, applyDesktop, resetDesktop, currentDesktop };
window.OSDesktopSkins = api;

export default api;
