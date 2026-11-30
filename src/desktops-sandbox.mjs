/* Desktops, for real: plan and apply inside a CodeSandbox microVM.
 *
 * The browser picker in desktops-page/ cannot read /etc/os-release or install
 * packages, so the page asks this module to do the work in a throwaway cloud
 * machine instead of claiming the whole thing is a preview.
 *
 * Two rules keep the endpoint safe:
 *   1. Commands never come from the client. The page sends item ids and this
 *      module builds every command from the catalog below.
 *   2. Every apply runs in the visitor's own CodeSandbox VM (or the shared
 *      anonymous one), never on the server host.
 *
 * The catalog and the package matrix mirror desktops/src-tauri/src, so the
 * same selection produces the same packages on Arch, Fedora and Debian.
 */
import { CodeSandbox } from "@codesandbox/sdk";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const STATE_FILE =
  process.env.DESKTOPS_SANDBOX_STATE || resolve(process.cwd(), "desktops-sandboxes.json");
const TEMPLATE_ID = String(process.env.DESKTOPS_SANDBOX_TEMPLATE || "").trim();
const MAX_SANDBOXES = Math.max(1, Number(process.env.DESKTOPS_SANDBOX_LIMIT) || 3);
const HIBERNATION_SECONDS = 30 * 60;
const ENV_TTL_MS = 60_000;
const MAX_LOGS = 4000;
const MAX_JOBS = 25;
const COMMAND_TIMEOUT_MS = Math.max(60_000, Number(process.env.DESKTOPS_COMMAND_TIMEOUT) || 15 * 60_000);
const ENV_TIMEOUT_MS = 90_000;

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms),
    ),
  ]);
}

export function isDesktopsSandboxEnabled() {
  return Boolean(String(process.env.CSB_API_KEY || "").trim());
}

let sdkClient = null;
function sdk() {
  if (!sdkClient) sdkClient = new CodeSandbox(String(process.env.CSB_API_KEY || "").trim());
  return sdkClient;
}

/* ---------- catalog (mirrors src-tauri/src/catalog.rs) ---------- */

const CATALOG = [
  ["kde", "KDE Plasma", "desktop", "Modern, flexible and familiar. Works like Windows out of the box.", ["plasmashell"], ["kde", "plasma"], "plasma"],
  ["gnome", "GNOME", "desktop", "Clean and focused, with a workflow built around activities.", ["gnome-shell"], ["gnome", "ubuntu"], "gnome"],
  ["cosmic", "COSMIC", "desktop", "System76's new desktop, written in Rust, with optional tiling.", ["cosmic-session", "cosmic-comp"], ["cosmic"], "cosmic"],
  ["xfce", "Xfce", "desktop", "Light and traditional. Good on older hardware.", ["xfce4-session"], ["xfce"], "xfce"],
  ["cinnamon", "Cinnamon", "desktop", "Linux Mint's desktop. A taskbar, a menu, no surprises.", ["cinnamon"], ["cinnamon", "x-cinnamon"], "cinnamon"],
  ["budgie", "Budgie", "desktop", "Simple and elegant, with a side panel for notifications.", ["budgie-desktop", "budgie-wm"], ["budgie"], "budgie-desktop"],
  ["mate", "MATE", "desktop", "The classic GNOME 2 layout, still maintained.", ["mate-session"], ["mate"], "mate"],
  ["lxqt", "LXQt", "desktop", "Lightweight Qt desktop.", ["lxqt-session"], ["lxqt"], "lxqt"],
  ["deepin", "Deepin", "desktop", "Polished desktop from the deepin project.", ["startdde", "dde-desktop"], ["deepin", "dde"], "deepin"],
  ["enlightenment", "Enlightenment", "desktop", "Fast and unusual, with lots of eye candy.", ["enlightenment"], ["enlightenment"], "enlightenment"],
  ["lxde", "LXDE", "desktop", "Very light GTK desktop.", ["startlxde", "lxsession"], ["lxde"], "LXDE"],
  ["hyprland", "Hyprland", "wm", "Animated tiling compositor. The home of most riced setups.", ["Hyprland", "hyprland"], ["hyprland"], "hyprland"],
  ["niri", "niri", "wm", "Scrollable tiling. Windows sit on an endless strip.", ["niri"], ["niri"], "niri"],
  ["sway", "Sway", "wm", "i3 for Wayland. Stable and keyboard driven.", ["sway"], ["sway"], "sway"],
  ["labwc", "labwc", "wm", "Openbox-style stacking compositor for Wayland.", ["labwc"], ["labwc"], "labwc"],
  ["i3", "i3", "wm", "The classic manual tiling window manager for X11.", ["i3"], ["i3"], "i3"],
  ["bspwm", "bspwm", "wm", "Binary space partitioning, configured with shell scripts.", ["bspwm"], ["bspwm"], "bspwm"],
  ["awesome", "awesome", "wm", "Tiling and floating, configured in Lua.", ["awesome"], ["awesome"], "awesome"],
  ["qtile", "qtile", "wm", "Tiling window manager written and configured in Python.", ["qtile"], ["qtile"], "qtile"],
  ["xmonad", "xmonad", "wm", "Tiling window manager configured in Haskell.", ["xmonad"], ["xmonad"], "xmonad"],
].map(([id, name, kind, description, binaries, sessions, loginSession]) => ({
  id,
  name,
  kind,
  description,
  binaries,
  sessions,
  loginSession,
}));

export const SHELLS = [
  ["fiordland", "Fiordland Shell", "https://github.com/fiordland-shell/fiordland"],
  ["noctalia", "Noctalia", "https://github.com/noctalia-dev/noctalia-shell"],
  ["dux", "Dux Shell", "https://github.com/dux-shell/dux"],
  ["caelestia", "Caelestia", "https://github.com/caelestia-dots/shell"],
  ["illogical-impulse", "Illogical-Impulse", "https://github.com/end-4/dots-hyprland"],
  ["hyde", "HyDE", "https://github.com/HyDE-Project/HyDE"],
  ["ml4w", "ML4W", "https://github.com/mylinuxforwork/dotfiles"],
  ["jakoolit", "JaKooLit", "https://github.com/JaKooLit/Hyprland-Dots"],
].map(([id, name, repo]) => ({ id, name, repo }));

const SHELL_IDS = new Set(SHELLS.map((shell) => shell.id));
const ITEM_IDS = new Set(CATALOG.map((item) => item.id));
const itemById = (id) => CATALOG.find((item) => item.id === id) || null;

function packagesFor(id, d) {
  if (d.family === "arch") {
    return {
      kde: ["plasma-meta"],
      gnome: ["gnome"],
      cosmic: ["cosmic"],
      xfce: ["xfce4", "xfce4-goodies"],
      cinnamon: ["cinnamon"],
      budgie: ["budgie-desktop"],
      mate: ["mate", "mate-extra"],
      lxqt: ["lxqt"],
      deepin: ["deepin", "deepin-extra"],
      enlightenment: ["enlightenment"],
      lxde: ["lxde"],
      hyprland: ["hyprland"],
      niri: ["niri"],
      sway: ["sway"],
      labwc: ["labwc"],
      i3: ["i3-wm"],
      bspwm: ["bspwm", "sxhkd"],
      awesome: ["awesome"],
      qtile: ["qtile"],
      xmonad: ["xmonad", "xmonad-contrib"],
    }[id] || [];
  }
  if (d.family === "fedora") {
    return {
      kde: ["@kde-desktop-environment"],
      gnome: ["@gnome-desktop"],
      cosmic: ["cosmic-desktop"],
      xfce: ["@xfce-desktop-environment"],
      cinnamon: ["@cinnamon-desktop-environment"],
      budgie: ["@budgie-desktop-environment"],
      mate: ["@mate-desktop-environment"],
      lxqt: ["@lxqt-desktop-environment"],
      deepin: ["@deepin-desktop-environment"],
      enlightenment: ["enlightenment"],
      lxde: ["@lxde-desktop-environment"],
      hyprland: ["hyprland"],
      niri: ["niri"],
      sway: ["sway"],
      labwc: ["labwc"],
      i3: ["i3"],
      bspwm: ["bspwm", "sxhkd"],
      awesome: ["awesome"],
      qtile: ["qtile"],
      xmonad: ["xmonad"],
    }[id] || [];
  }
  if (d.family === "debian") {
    const deps = {
      kde: ["kde-plasma-desktop"],
      gnome: [d.isUbuntu ? "ubuntu-desktop" : "task-gnome-desktop"],
      cosmic: ["cosmic-session"],
      xfce: ["xfce4", "xfce4-goodies"],
      cinnamon: ["cinnamon-desktop-environment"],
      budgie: [d.isUbuntu ? "ubuntu-budgie-desktop" : "budgie-desktop"],
      mate: [d.isUbuntu ? "ubuntu-mate-desktop" : "mate-desktop-environment"],
      lxqt: ["lxqt"],
      deepin: ["ubuntudde-dde"],
      enlightenment: ["enlightenment"],
      lxde: ["lxde"],
      hyprland: ["hyprland"],
      niri: ["niri"],
      sway: ["sway"],
      labwc: ["labwc"],
      i3: ["i3"],
      bspwm: ["bspwm", "sxhkd"],
      awesome: ["awesome"],
      qtile: ["qtile"],
      xmonad: ["xmonad"],
    };
    return deps[id] || [];
  }
  return [];
}

function installCommand(packages, d) {
  if (!packages.length) return null;
  if (d.family === "arch") return `pacman -S --needed --noconfirm ${packages.join(" ")}`;
  if (d.family === "fedora") return `dnf install -y ${packages.join(" ")}`;
  if (d.family === "debian") return `apt-get install -y ${packages.join(" ")}`;
  return null;
}

function removeCommands(packages, d) {
  if (!packages.length) return [];
  if (d.family === "arch") return [`pacman -Rns --noconfirm ${packages.join(" ")}`];
  if (d.family === "fedora")
    return [
      `dnf remove -y --setopt=clean_requirements_on_remove=True ${packages.join(" ")}`,
    ];
  if (d.family === "debian")
    return [
      `apt-get purge -y ${packages.join(" ")}`,
      "apt-get autoremove --purge -y",
    ];
  return [];
}

function repoFor(id, d) {
  if (d.family === "fedora") {
    const repo = {
      cosmic: "ryanabx/cosmic-epoch",
      hyprland: "solopasha/hyprland",
      niri: "yalter/niri",
      qtile: "frostyx/qtile",
    }[id];
    if (!repo) return null;
    return {
      label: `COPR ${repo}`,
      detail: "Fedora COPR repositories are enabled before the package is installed.",
      commands: [`dnf install -y dnf-plugins-core && dnf copr enable -y ${repo}`],
    };
  }

  if (d.family !== "debian") return null;

  if (id === "cosmic") {
    return {
      label: "System76 apt repository",
      detail: "Adds apt.pop-os.org/release with a signed key, then installs cosmic-session.",
      commands: [
        [
          "set -e",
          "install -d -m 0755 /etc/apt/keyrings",
          "apt-get install -y curl gnupg ca-certificates",
          "curl -fsSL https://apt.pop-os.org/pop-os.gpg | gpg --dearmor --yes -o /etc/apt/keyrings/pop-os.gpg",
          '. /etc/os-release',
          'echo "deb [signed-by=/etc/apt/keyrings/pop-os.gpg] https://apt.pop-os.org/release ${VERSION_CODENAME} main" > /etc/apt/sources.list.d/pop-os.list',
          "apt-get update -y",
        ].join("\n"),
      ],
    };
  }
  if (id === "deepin" && d.isUbuntu) {
    return {
      label: "PPA ppa:ubuntudde-dev/stable",
      detail: "The UbuntuDDE PPA provides the deepin desktop packages.",
      commands: [
        [
          "set -e",
          "apt-get install -y software-properties-common",
          "add-apt-repository -y ppa:ubuntudde-dev/stable",
          "apt-get update -y",
        ].join("\n"),
      ],
    };
  }
  if (id === "hyprland" && d.isUbuntu) {
    return {
      label: "PPA ppa:cppiber/hyprland",
      detail: "The cppiber PPA packages Hyprland for Ubuntu releases.",
      commands: [
        [
          "set -e",
          "apt-get install -y software-properties-common",
          "add-apt-repository -y ppa:cppiber/hyprland",
          "apt-get update -y",
        ].join("\n"),
      ],
    };
  }
  return null;
}

function specialInstall(id, d) {
  if (d.family !== "debian") return null;
  if (id === "niri") {
    return [
      "if ! command -v cargo >/dev/null 2>&1; then",
      "  echo 'Rust toolchain not found. Install rustup first: https://rustup.rs' >&2",
      "  exit 1",
      "fi",
      "cargo install --git https://github.com/YaLTeR/niri.git --locked",
    ].join("\n");
  }
  if (id === "hyprland" && !d.isUbuntu) {
    return [
      "set -e",
      "apt-get install -y git meson ninja-build cmake g++ pkg-config libwayland-dev libxkbcommon-dev libinput-dev libdrm-dev libgbm-dev libpixman-1-dev libseat-dev libudev-dev libxcb1-dev libxcb-render0-dev libxcb-xfixes0-dev libxcb-icccm4-dev libxcb-composite0-dev libxcb-res0-dev",
      "rm -rf /tmp/hyprland-build",
      "git clone --depth=1 https://github.com/hyprwm/Hyprland /tmp/hyprland-build",
      "cd /tmp/hyprland-build",
      "meson setup build --buildtype=release",
      "ninja -C build",
      "ninja -C build install",
    ].join("\n");
  }
  return null;
}

function shellInstallScript(id, repo) {
  return [
    "set -e",
    `dest="$HOME/.local/share/desktops/${id}"`,
    'mkdir -p "$HOME/.local/share/desktops"',
    'if [ ! -d "$dest/.git" ]; then',
    `  git clone --depth=1 ${repo} "$dest"`,
    "else",
    '  git -C "$dest" pull --ff-only || true',
    "fi",
    'if [ -f "$dest/install.sh" ]; then',
    '  cd "$dest" && bash install.sh',
    'elif [ -f "$dest/setup.sh" ]; then',
    '  cd "$dest" && bash setup.sh',
    'elif [ -f "$dest/install" ]; then',
    '  cd "$dest" && bash install',
    'elif [ -d "$dest/hypr" ]; then',
    '  mkdir -p "$HOME/.config"',
    '  cp -rT "$dest/hypr" "$HOME/.config/hypr"',
    '  echo "Copied the hypr config from $dest"',
    "else",
    '  echo "No installer script found in $dest; the repository was cloned for manual setup." >&2',
    "  exit 1",
    "fi",
  ].join("\n");
}

function loginCommands(target, d, displayManager) {
  const session = target.loginSession;
  if (displayManager === "sddm") {
    return [
      `install -d -m 0755 /etc/sddm.conf.d`,
      `printf '[General]\\nSession=%s\\n' '${session}' > /etc/sddm.conf.d/99-desktops-session.conf`,
    ];
  }
  if (displayManager === "gdm") {
    return [
      [
      'user="${SUDO_USER:-$USER}"',
      'file="/var/lib/AccountsService/users/$user"',
      "install -d -m 0755 /var/lib/AccountsService/users",
      'if [ -f "$file" ] && grep -q \'^XSession=\' "$file"; then',
      `  sed -i 's|^XSession=.*|XSession=${session}|' "$file"`,
      'elif [ -f "$file" ]; then',
      `  sed -i '/^\\[User\\]/a XSession=${session}' "$file"`,
      "else",
      `  printf '[User]\\nXSession=${session}\\n' > "$file"`,
      "fi",
      ].join("\n"),
    ];
  }
  if (displayManager === "lightdm") {
    return [
      "install -d -m 0755 /etc/lightdm/lightdm.conf.d",
      `printf '[Seat:*]\\nuser-session=%s\\n' '${session}' > /etc/lightdm/lightdm.conf.d/99-desktops-session.conf`,
    ];
  }
  return [];
}

function sourceLabel(id, d) {
  const repo = repoFor(id, d);
  if (repo) return repo.label;
  if (d.family === "arch") return "pacman (official)";
  if (d.family === "fedora") return "dnf (official)";
  if (d.family === "debian") return "apt (official)";
  return "unsupported";
}

/**
 * Builds the same plan the native app would, for the detected distribution.
 * `commands` are plain strings; privileged ones are prefixed here.
 */
export function buildPlan({ selected = [], shell = "", defaultLogin = null }, env) {
  const d = {
    family: env.family,
    isUbuntu: Boolean(env.isUbuntu),
  };
  const privileged = (command) => {
    if (!command) return command;
    if (!env.needsSudo) return command;
    // A multi-line script has to stay one program argument, or sudo would only
    // escalate its first line and the rest would run as the sandbox user.
    if (!command.includes("\n")) return `sudo -n ${command}`;
    return `sudo -n bash -lc ${shellQuote(command)}`;
  };

  const selectedIds = new Set([...selected].filter((id) => ITEM_IDS.has(id)));
  const installed = new Set(env.installed || []);
  const inUse = env.inUse || null;
  const steps = [];
  const notes = [];

  const adds = [...selectedIds].filter((id) => !installed.has(id));
  const removes = [...installed].filter((id) => !inUse && !selectedIds.has(id));

  // Fresh sandboxes have no package index, so the first real step refreshes it.
  if ((adds.length || removes.length) && d.family === "debian") {
    steps.push({
      kind: "repo",
      title: "Refresh apt package lists",
      detail: "A fresh machine has no package index yet.",
      commands: [privileged("apt-get update -y")],
    });
  } else if ((adds.length || removes.length) && d.family === "fedora") {
    steps.push({
      kind: "repo",
      title: "Refresh dnf package lists",
      detail: "A fresh machine has no package index yet.",
      commands: [privileged("dnf makecache -y")],
    });
  } else if ((adds.length || removes.length) && d.family === "arch") {
    steps.push({
      kind: "repo",
      title: "Refresh pacman package lists",
      detail: "A fresh machine has no package index yet.",
      commands: [privileged("pacman -Sy --noconfirm")],
    });
  }

  const seenRepos = new Set();
  for (const id of adds) {
    const repo = repoFor(id, d);
    if (!repo || seenRepos.has(repo.label)) continue;
    seenRepos.add(repo.label);
    steps.push({
      kind: "repo",
      title: `Enable ${repo.label}`,
      detail: repo.detail,
      commands: repo.commands.map(privileged),
    });
  }

  for (const id of adds) {
    const item = itemById(id);
    if (!item) continue;
    const packages = packagesFor(id, d);
    const special = specialInstall(id, d);
    const commands = [];
    if (special) commands.push(privileged(special));
    else {
      const install = installCommand(packages, d);
      if (install) commands.push(privileged(install));
    }
    if (!commands.length) continue;
    steps.push({
      kind: "install",
      title: `Install ${item.name}`,
      detail: `${packages.join(" ") || "source build"} via ${sourceLabel(id, d)}. ${item.description}`,
      commands,
    });
  }

  for (const id of removes) {
    const item = itemById(id);
    if (!item) continue;
    const commands = removeCommands(packagesFor(id, d), d).map(privileged);
    if (!commands.length) continue;
    steps.push({
      kind: "remove",
      title: `Remove ${item.name}`,
      detail: `Unticked, so its packages and unused dependencies are purged.`,
      commands,
    });
  }

  if (shell && shell !== "none" && SHELL_IDS.has(shell) && selectedIds.has("hyprland")) {
    const preset = SHELLS.find((entry) => entry.id === shell);
    steps.push({
      kind: "shell",
      title: "Back up the current Hyprland config",
      detail: "Moves ~/.config/hypr aside with a timestamp so the new shell starts clean.",
      commands: [
        [
          'if [ -e "$HOME/.config/hypr" ]; then',
          '  backup="$HOME/.config/hypr.bak.$(date +%Y%m%d-%H%M%S)"',
          '  mv "$HOME/.config/hypr" "$backup"',
          '  echo "Backed up ~/.config/hypr to $backup"',
          "fi",
        ].join("\n"),
      ],
    });
    steps.push({
      kind: "shell",
      title: `Install the ${preset.name} shell`,
      detail: `Clones ${preset.repo} and runs its installer into ~/.config.`,
      commands: [shellInstallScript(preset.id, preset.repo)],
    });
    notes.push(
      "Shell installers can ask questions. If one stops waiting for input, the command times out and the rest is stopped.",
    );
  }

  if (defaultLogin && selectedIds.has(defaultLogin) && itemById(defaultLogin)) {
    const target = itemById(defaultLogin);
    const commands = loginCommands(target, d, env.displayManager).map(privileged);
    steps.push({
      kind: "login",
      title: `Default login: ${target.name}`,
      detail: commands.length
        ? `Writes the default session for ${env.displayManager}.`
        : "No supported display manager was found.",
      commands,
    });
    if (!commands.length) {
      notes.push(`Pick ${target.name} (${target.loginSession}) manually from the login screen.`);
    }
  }

  if (!steps.length) {
    notes.push("Nothing would change. Tick a desktop to install it, or untick an installed one to remove it.");
  }
  notes.push(
    "These commands run in your cloud sandbox, so packages are installed there, not on your own computer.",
  );

  return {
    steps: steps.filter((step) => step.commands.length),
    notes,
    system: systemPayload(env),
  };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function systemPayload(env) {
  return {
    distro: {
      name: env.distroName || "Linux",
      id: env.distroId || "",
      family: env.family,
      isUbuntu: Boolean(env.isUbuntu),
      packageManager: env.packageManager || "",
    },
    displayManager: env.displayManager || null,
    currentSession: env.inUse || null,
    installed: env.installed || [],
    privileged: Boolean(env.privileged),
    sandbox: env.sandbox || null,
  };
}

/* ---------- sandbox state ---------- */

async function loadState() {
  try {
    const raw = await readFile(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function saveState(state) {
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

async function pruneState(state) {
  const entries = Object.entries(state).sort((a, b) => (b[1].lastUsed || 0) - (a[1].lastUsed || 0));
  const keep = entries.slice(0, MAX_SANDBOXES);
  const drop = entries.slice(MAX_SANDBOXES);
  for (const [, record] of drop) {
    sdk()
      .sandboxes.delete(record.id)
      .catch(() => {});
  }
  return Object.fromEntries(keep);
}

const sandboxCache = new Map();

/** The visitor's own sandbox, or the shared anonymous one. */
export async function getSandbox(userKey) {
  const key = String(userKey || "shared").slice(0, 120);
  const cached = sandboxCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.sandbox;

  const state = await loadState();
  const record = state[key];
  if (record && record.id) {
    try {
      const sandbox = await sdk().sandboxes.resume(record.id);
      record.lastUsed = Date.now();
      state[key] = record;
      await saveState(state);
      sandboxCache.set(key, { sandbox, at: Date.now() });
      return sandbox;
    } catch {
      /* Fall through to a fresh sandbox. */
    }
  }

  const created = await sdk().sandboxes.create({
    title: `abyss-desktops-${key}`.slice(0, 70),
    privacy: "private",
    hibernationTimeoutSeconds: HIBERNATION_SECONDS,
    ...(TEMPLATE_ID ? { id: TEMPLATE_ID } : {}),
  });
  state[key] = { id: created.id, createdAt: Date.now(), lastUsed: Date.now() };
  await saveState(await pruneState(state));
  sandboxCache.set(key, { sandbox: created, at: Date.now() });
  return created;
}

/* ---------- detection ---------- */

const DETECT_SCRIPT = [
  ". /etc/os-release 2>/dev/null || true",
  'echo "os_id=${ID:-}"',
  'echo "os_name=${PRETTY_NAME:-${NAME:-}}"',
  'echo "os_like=${ID_LIKE:-}"',
  'echo "uid=$(id -u)"',
  'echo "sudo=$(command -v sudo >/dev/null 2>&1 && echo yes || echo no)"',
  "echo \"pm=$(for p in apt-get dnf pacman; do command -v $p >/dev/null 2>&1 && printf '%s ' $p; done)\"",
  "for b in " + [...new Set(CATALOG.flatMap((item) => item.binaries))].join(" ") + '; do command -v "$b" >/dev/null 2>&1 && echo "bin:$b"; done',
  'echo "session=${XDG_CURRENT_DESKTOP:-}"',
  "for d in sddm gdm3 gdm lightdm; do command -v $d >/dev/null 2>&1 && echo \"dm:$d\"; done",
  "for file in /usr/share/xsessions/*.desktop /usr/share/wayland-sessions/*.desktop; do [ -e \"$file\" ] && echo \"desktop:$file\"; done",
  "true",
].join("\n");

function parseDetection(output) {
  const values = {};
  const bins = new Set();
  const dms = new Set();
  for (const raw of String(output || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("bin:")) bins.add(line.slice(4));
    else if (line.startsWith("dm:")) dms.add(line.slice(3).replace(/^gdm3$/, "gdm"));
    else {
      const index = line.indexOf("=");
      if (index > 0) values[line.slice(0, index)] = line.slice(index + 1);
    }
  }
  const id = String(values.os_id || "").trim();
  const like = String(values.os_like || "").split(/\s+/).filter(Boolean);
  const tokens = [id, ...like].map((token) => token.toLowerCase());
  let family = "unknown";
  if (tokens.includes("arch")) family = "arch";
  else if (tokens.some((token) => ["fedora", "rhel", "centos"].includes(token))) family = "fedora";
  else if (tokens.some((token) => ["debian", "ubuntu", "linuxmint", "pop", "raspbian"].includes(token)))
    family = "debian";
  const packageManager = family === "arch" ? "pacman" : family === "fedora" ? "dnf" : family === "debian" ? "apt" : "";

  const installed = CATALOG.filter((item) => item.binaries.some((bin) => bins.has(bin))).map((item) => item.id);
  const displayManager = dms.has("sddm")
    ? "sddm"
    : dms.has("gdm")
      ? "gdm"
      : dms.has("lightdm")
        ? "lightdm"
        : null;

  return {
    distroName: values.os_name || id || "Linux",
    distroId: id,
    family,
    isUbuntu: id === "ubuntu" || like.includes("ubuntu"),
    packageManager,
    installed,
    inUse: values.session ? String(values.session).toLowerCase() : null,
    displayManager,
    uid: Number(values.uid || 0),
    hasSudo: values.sudo === "yes",
  };
}

const envCache = new Map();

/* One live connection per sandbox. Reconnecting a Sandbox object after
   disconnect() hangs, so the client is kept and only dropped when it has been
   idle long enough for the VM to hibernate. */
const clientCache = new Map();
const CLIENT_TTL_MS = 5 * 60_000;

async function getClient(key) {
  const cached = clientCache.get(key);
  if (cached && Date.now() - cached.at < CLIENT_TTL_MS) {
    cached.at = Date.now();
    return cached.client;
  }
  if (cached) {
    clientCache.delete(key);
    sandboxCache.delete(key);
    cached.client.disconnect().catch(() => {});
  }
  const sandbox = await getSandbox(key);
  const client = await withTimeout(
    sandbox.connect(),
    ENV_TIMEOUT_MS,
    "Connecting to the cloud sandbox",
  );
  clientCache.set(key, { client, at: Date.now() });
  return client;
}

export async function inspectEnvironment(userKey, { force = false } = {}) {
  if (!isDesktopsSandboxEnabled()) {
    const error = new Error(
      "Cloud apply is not configured yet. Add CSB_API_KEY to the server environment.",
    );
    error.status = 503;
    throw error;
  }
  const key = String(userKey || "shared");
  const cached = envCache.get(key);
  if (!force && cached && Date.now() - cached.at < ENV_TTL_MS) return cached.env;
  // An apply job owns the sandbox connection; probing it concurrently can
  // stall, so keep serving the last known environment while it runs.
  const busy = [...jobs.values()].some((job) => job.owner === key && job.status === "running");
  if (busy && cached) return cached.env;

  const client = await getClient(key);
  const sandbox = await getSandbox(key);
  try {
    const output = await withTimeout(
      client.commands.run(DETECT_SCRIPT, { name: "detect system" }),
      ENV_TIMEOUT_MS,
      "Reading the cloud sandbox",
    );
    const detection = parseDetection(output);
    const env = {
      ...detection,
      needsSudo: detection.uid !== 0,
      privileged: detection.uid === 0 || detection.hasSudo,
      sandbox: {
        id: sandbox.id,
        provider: "codesandbox",
        title: `cloud sandbox · ${sandbox.id.slice(0, 8)}`,
      },
    };
    envCache.set(key, { env, at: Date.now() });
    return env;
  } catch (error) {
    if (cached) return cached.env;
    throw error;
  }
}

export async function environmentPayload(userKey) {
  const env = await inspectEnvironment(userKey);
  const unavailable = {};
  if (env.family === "debian" && !env.isUbuntu) {
    unavailable.deepin = "The Deepin packages need Ubuntu (ppa:ubuntudde-dev/stable).";
  }
  if (env.family === "unknown") {
    unavailable.all = "This machine is not Arch, Fedora or Debian based, so packages cannot be mapped.";
  }
  return {
    ...systemPayload(env),
    distro: {
      ...systemPayload(env).distro,
      packageManager: env.packageManager,
    },
    available: env.family !== "unknown",
    unavailable,
  };
}

/* ---------- apply jobs ---------- */

const jobs = new Map();

/* apt and dnf write progress with carriage returns and escape codes. Keep the
   lines a person would read and drop the spinner frames. */
function cleanOutputLine(value) {
  const line = String(value || "")
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/\s+$/, "");
  if (!line.trim()) return "";
  if (/^\d+%/.test(line)) return "";
  if (/^(Reading package lists|Building dependency tree|Reading state information)/i.test(line))
    return "";
  return line;
}

function newJobId() {
  return "job_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function trimJobs() {
  const entries = [...jobs.entries()].sort((a, b) => b[1].startedAt - a[1].startedAt);
  for (const [id] of entries.slice(MAX_JOBS)) jobs.delete(id);
}

export function getJob(id, userKey) {
  const job = jobs.get(String(id || ""));
  if (!job || job.owner !== String(userKey || "shared")) return null;
  return {
    id: job.id,
    status: job.status,
    logs: job.logs,
    result: job.result,
    startedAt: job.startedAt,
  };
}

export async function startApply({ userKey, selection }) {
  const key = String(userKey || "shared");
  for (const job of jobs.values()) {
    if (job.owner === key && job.status === "running") {
      const error = new Error("A change is already running in this sandbox. Wait for it to finish.");
      error.status = 409;
      throw error;
    }
  }

  const env = await inspectEnvironment(key, { force: true });
  const plan = buildPlan(selection, env);
  const id = newJobId();
  const job = {
    id,
    owner: key,
    status: "running",
    startedAt: Date.now(),
    logs: [],
    result: null,
  };
  jobs.set(id, job);
  trimJobs();

  const push = (kind, text) => {
    const lines = String(text == null ? "" : text).replace(/\r\n/g, "\n").split("\n");
    for (const line of lines) {
      if (!line.trim() && kind !== "out") continue;
      job.logs.push({ kind, text: line });
    }
    if (job.logs.length > MAX_LOGS) job.logs.splice(0, job.logs.length - MAX_LOGS);
  };

  void (async () => {
    const total = plan.steps.reduce((n, step) => n + step.commands.length, 0);
    push("sys", `${env.distroName} · cloud sandbox · ${total} command(s)`);
    if (!env.privileged) {
      push(
        "note",
        "This sandbox cannot use sudo, so privileged package commands will fail. The native app in desktops/ can apply the same plan on your own Linux machine.",
      );
    }

    let ran = 0;
    let failed = null;
    try {
      const client = await getClient(key);

      for (const step of plan.steps) {
        if (failed) break;
        push("step", step.title);
        for (const command of step.commands) {
          if (failed) break;
          push("dry", `$ ${command.split("\n")[0]}${command.includes("\n") ? " …" : ""}`);
          let running = null;
          let subscription = null;
          try {
            running = await client.commands.runBackground(command, { name: step.title });
            await running.open();
            let buffer = "";
            subscription = running.onOutput((chunk) => {
              buffer += String(chunk);
              const parts = buffer.split(/\r\n|\r|\n/);
              buffer = parts.pop() || "";
              for (const raw of parts) {
                const line = cleanOutputLine(raw);
                if (line) push("out", line);
              }
            });
            await withTimeout(
              running.waitUntilComplete(),
              COMMAND_TIMEOUT_MS,
              `"${step.title}"`,
            );
            const tail = cleanOutputLine(buffer);
            if (tail) push("out", tail);
            if (running.status === "FINISHED") {
              ran += 1;
              push("done", `✓ ${step.title}`);
            } else {
              failed = `${step.title} failed (${running.status.toLowerCase()}).`;
              push("fail", failed);
            }
          } catch (error) {
            failed = `${step.title} failed: ${error.message}`;
            push("fail", failed);
          } finally {
            subscription?.dispose?.();
            if (failed && running && running.status === "RUNNING") {
              await running.kill().catch(() => {});
            }
          }
        }
      }
    } catch (error) {
      failed = error.message || "The cloud sandbox failed.";
      push("fail", failed);
    }

    if (failed) {
      job.result = { ok: false, ran, failed };
      push("fail", "Stopped. The steps above are what ran before the failure.");
    } else {
      job.result = { ok: true, ran, failed: null };
      push("done", "Finished. The changes are live in your cloud sandbox.");
      envCache.delete(key);
    }
    job.status = failed ? "failed" : "done";
  })();

  return { id, env, plan };
}
