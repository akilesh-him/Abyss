import type {
  ApplyResult,
  Distro,
  ItemState,
  Plan,
  PlanStep,
  Selection,
  ShellState,
  SystemState,
} from "../types";

const distro: Distro = {
  id: "arch",
  idLike: "",
  name: "Arch Linux",
  family: "arch",
  packageManager: "pacman",
  aurHelper: "yay",
  isUbuntu: false,
  isLinux: true,
};

type Def = [id: string, name: string, kind: "desktop" | "wm", description: string, packages: string];

const defs: Def[] = [
  ["kde", "KDE Plasma", "desktop", "Modern, flexible and familiar. Works like Windows out of the box.", "plasma-meta"],
  ["gnome", "GNOME", "desktop", "Clean and focused, with a workflow built around activities.", "gnome"],
  ["cosmic", "COSMIC", "desktop", "System76's new desktop, written in Rust, with optional tiling.", "cosmic"],
  ["xfce", "Xfce", "desktop", "Light and traditional. Good on older hardware.", "xfce4 xfce4-goodies"],
  ["cinnamon", "Cinnamon", "desktop", "Linux Mint's desktop. A taskbar, a menu, no surprises.", "cinnamon"],
  ["budgie", "Budgie", "desktop", "Simple and elegant, with a side panel for notifications.", "budgie-desktop"],
  ["mate", "MATE", "desktop", "The classic GNOME 2 layout, still maintained.", "mate mate-extra"],
  ["lxqt", "LXQt", "desktop", "Lightweight Qt desktop.", "lxqt"],
  ["deepin", "Deepin", "desktop", "Polished desktop from the deepin project.", "deepin deepin-extra"],
  ["enlightenment", "Enlightenment", "desktop", "Fast and unusual, with lots of eye candy.", "enlightenment"],
  ["lxde", "LXDE", "desktop", "Very light GTK desktop.", "lxde"],
  ["hyprland", "Hyprland", "wm", "Animated tiling compositor. The home of most riced setups.", "hyprland"],
  ["niri", "niri", "wm", "Scrollable tiling. Windows sit on an endless strip.", "niri"],
  ["sway", "Sway", "wm", "i3 for Wayland. Stable and keyboard driven.", "sway"],
  ["labwc", "labwc", "wm", "Openbox-style stacking compositor for Wayland.", "labwc"],
  ["i3", "i3", "wm", "The classic manual tiling window manager for X11.", "i3-wm"],
  ["bspwm", "bspwm", "wm", "Binary space partitioning, configured with shell scripts.", "bspwm sxhkd"],
  ["awesome", "awesome", "wm", "Tiling and floating, configured in Lua.", "awesome"],
  ["qtile", "Qtile", "wm", "Tiling window manager written and configured in Python.", "qtile"],
  ["xmonad", "xmonad", "wm", "Tiling window manager configured in Haskell.", "xmonad xmonad-contrib"],
];

const installed = new Set(["kde", "hyprland"]);

export const shells: ShellState[] = [
  { id: "fiordland", name: "Fiordland Shell", repo: "https://github.com/fiordland-shell/fiordland" },
  { id: "noctalia", name: "Noctalia", repo: "https://github.com/noctalia-dev/noctalia-shell" },
  { id: "dux", name: "Dux Shell", repo: "https://github.com/dux-shell/dux" },
  { id: "caelestia", name: "Caelestia", repo: "https://github.com/caelestia-dots/shell" },
  { id: "illogical-impulse", name: "Illogical-Impulse", repo: "https://github.com/end-4/dots-hyprland" },
  { id: "hyde", name: "HyDE", repo: "https://github.com/HyDE-Project/HyDE" },
  { id: "ml4w", name: "ML4W", repo: "https://github.com/mylinuxforwork/dotfiles" },
  { id: "jakoolit", name: "JaKooLit", repo: "https://github.com/JaKooLit/Hyprland-Dots" },
];

export function demoState(): SystemState {
  const items: ItemState[] = defs.map(([id, name, kind, description, packages]) => {
    const isInstalled = installed.has(id);
    const inUse = id === "kde";
    return {
      id,
      name,
      kind,
      description,
      available: true,
      installed: isInstalled,
      inUse,
      packages: packages.split(" "),
      source: "pacman",
      note: null,
      sessionId: id === "kde" ? "plasma" : id,
    };
  });
  return {
    distro,
    items,
    shells,
    currentSession: "kde",
    displayManager: "sddm",
    sessionList: ["Plasma", "Hyprland"],
  };
}

function planStep(key: string, kind: PlanStep["kind"], title: string, detail: string, display: string): PlanStep {
  return {
    key,
    kind,
    title,
    detail,
    commands: [{ display, program: "pacman", args: [], elevated: !display.startsWith("git") && !display.startsWith("if") }],
    notes: [],
  };
}

export function demoPlan(selection: Selection): Plan {
  const state = demoState();
  const selected = new Set(selection.selected);
  const steps: PlanStep[] = [];
  const notes: string[] = [];

  for (const item of state.items) {
    if (selected.has(item.id) && !item.installed) {
      steps.push(
        planStep(
          `install-${item.id}`,
          "install",
          `Install ${item.name}`,
          `${item.packages.join(" ")} via pacman (official). ${item.description}`,
          `sudo pacman -S --needed --noconfirm ${item.packages.join(" ")}`,
        ),
      );
    }
    if (item.installed && !item.inUse && !selected.has(item.id)) {
      steps.push(
        planStep(
          `remove-${item.id}`,
          "remove",
          `Remove ${item.name}`,
          `Unticked, so ${item.packages.join(" ")} and its unused dependencies are purged.`,
          `sudo pacman -Rns --noconfirm ${item.packages.join(" ")}`,
        ),
      );
    }
  }

  if (selection.shell && selection.shell !== "none" && selected.has("hyprland")) {
    const shell = shells.find((s) => s.id === selection.shell);
    if (shell) {
      steps.push(
        planStep(
          "shell-backup",
          "shell",
          "Back up the current Hyprland config",
          "Moves ~/.config/hypr aside with a timestamp so the new shell starts clean.",
          'if [ -e "$HOME/.config/hypr" ]; then\n  mv "$HOME/.config/hypr" "$HOME/.config/hypr.bak.$(date +%Y%m%d-%H%M%S)"\nfi',
        ),
      );
      steps.push(
        planStep(
          `shell-${shell.id}`,
          "shell",
          `Install the ${shell.name} shell`,
          `Clones ${shell.repo} and runs its installer into ~/.config.`,
          `git clone --depth=1 ${shell.repo} ~/.local/share/desktops/${shell.id}`,
        ),
      );
    }
  }

  const target = state.items.find((i) => i.id === selection.defaultLogin);
  if (target) {
    steps.push(
      planStep(
        `login-${target.id}`,
        "login",
        `Default login: ${target.name}`,
        "Writes the default session for SDDM.",
        "sudo bash -lc \"printf '[General]\\\\nSession=%s\\\\n' 'plasma' > /etc/sddm.conf.d/99-desktops-session.conf\"",
      ),
    );
  }

  if (!steps.length) {
    notes.push("Nothing would change. Tick a desktop to install it, or untick an installed one to remove it.");
  }
  notes.push("Privileged commands are executed through pkexec and will ask for authentication.");

  return { distro, steps, notes };
}

type Kind = "sys" | "cmd" | "dry" | "out" | "err" | "ok" | "fail" | "step" | "note" | "done";
export type Listener = (kind: Kind, text: string) => void;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function demoApply(
  plan: Plan,
  dryRun: boolean,
  emit: Listener,
): Promise<ApplyResult> {
  emit("sys", `${plan.distro.name} · ${dryRun ? "dry run" : "apply"} · ${plan.steps.reduce((n, s) => n + s.commands.length, 0)} command(s)`);
  let ran = 0;
  for (const step of plan.steps) {
    emit("step", step.title);
    for (const command of step.commands) {
      for (const line of command.display.split("\n")) {
        emit(dryRun ? "dry" : "cmd", `$ ${line}`);
      }
      await sleep(dryRun ? 90 : 420);
      if (!dryRun) {
        emit("out", dryRun ? "" : `→ ${step.kind === "remove" ? "cleanly removed" : "done"}`);
        emit("ok", "");
      }
      ran += 1;
    }
    for (const note of step.notes) emit("note", note);
  }
  emit("done", dryRun ? "Dry run complete. Nothing was changed." : "All commands finished.");
  return { ok: true, ran, failed: null };
}
