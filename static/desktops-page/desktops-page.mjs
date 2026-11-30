/* Desktops: the browser page behind #desktops.
 *
 * This is the pick-and-review UI from the standalone Tauri app in `desktops/`,
 * running on sample data. A page cannot read /etc/os-release or run pacman, so
 * the detector and the executor only exist in the native app; here every
 * command is printed instead of executed, and the "dry run" switch is honest
 * about it instead of pretending.
 *
 * Mounted by index.html: <section id="v-desktops"><div id="desktops-root"></div>.
 */

const ICONS = {
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
  chevron:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  star:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17.2 6.4 20.1l1.2-6.2L3 9.6l6.3-.8z"/></svg>',
  arrow:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13m-5-6 6 6-6 6"/></svg>',
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
};

/* Same catalog and Arch package names as src-tauri/src/catalog.rs and the
   browser demo in the app (desktops/src/lib/demo.ts). */
const DESKTOPS = [
  ["kde", "KDE Plasma", "Modern, flexible and familiar. Works like Windows out of the box.", ["plasma-meta"]],
  ["gnome", "GNOME", "Clean and focused, with a workflow built around activities.", ["gnome"]],
  ["cosmic", "COSMIC", "System76's new desktop, written in Rust, with optional tiling.", ["cosmic"]],
  ["xfce", "Xfce", "Light and traditional. Good on older hardware.", ["xfce4", "xfce4-goodies"]],
  ["cinnamon", "Cinnamon", "Linux Mint's desktop. A taskbar, a menu, no surprises.", ["cinnamon"]],
  ["budgie", "Budgie", "Simple and elegant, with a side panel for notifications.", ["budgie-desktop"]],
  ["mate", "MATE", "The classic GNOME 2 layout, still maintained.", ["mate", "mate-extra"]],
  ["lxqt", "LXQt", "Lightweight Qt desktop.", ["lxqt"]],
  ["deepin", "Deepin", "Polished desktop from the deepin project.", ["deepin", "deepin-extra"]],
  ["enlightenment", "Enlightenment", "Fast and unusual, with lots of eye candy.", ["enlightenment"]],
  ["lxde", "LXDE", "Very light GTK desktop.", ["lxde"]],
];

const WMS = [
  ["hyprland", "Hyprland", "Animated tiling compositor. The home of most riced setups.", ["hyprland"]],
  ["niri", "niri", "Scrollable tiling. Windows sit on an endless strip.", ["niri"]],
  ["sway", "Sway", "i3 for Wayland. Stable and keyboard driven.", ["sway"]],
  ["labwc", "labwc", "Openbox-style stacking compositor for Wayland.", ["labwc"]],
  ["i3", "i3", "The classic manual tiling window manager for X11.", ["i3-wm"]],
  ["bspwm", "bspwm", "Binary space partitioning, configured with shell scripts.", ["bspwm", "sxhkd"]],
  ["awesome", "awesome", "Tiling and floating, configured in Lua.", ["awesome"]],
  ["qtile", "Qtile", "Tiling window manager written and configured in Python.", ["qtile"]],
  ["xmonad", "xmonad", "Tiling window manager configured in Haskell.", ["xmonad", "xmonad-contrib"]],
];

const SHELLS = [
  ["fiordland", "Fiordland Shell", "https://github.com/fiordland-shell/fiordland"],
  ["noctalia", "Noctalia", "https://github.com/noctalia-dev/noctalia-shell"],
  ["dux", "Dux Shell", "https://github.com/dux-shell/dux"],
  ["caelestia", "Caelestia", "https://github.com/caelestia-dots/shell"],
  ["illogical-impulse", "Illogical-Impulse", "https://github.com/end-4/dots-hyprland"],
  ["hyde", "HyDE", "https://github.com/HyDE-Project/HyDE"],
  ["ml4w", "ML4W", "https://github.com/mylinuxforwork/dotfiles"],
  ["jakoolit", "JaKooLit", "https://github.com/JaKooLit/Hyprland-Dots"],
];

/* ---------- tiny DOM helper (same shape as os/os-apps.mjs) ---------- */

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "html") node.innerHTML = value;
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- sample system ---------- */

const INSTALLED = new Set(["kde", "hyprland"]);
const IN_USE = "kde";

const ITEMS = [
  ...DESKTOPS.map(([id, name, description, packages]) => ({
    id,
    name,
    description,
    packages,
    kind: "desktop",
  })),
  ...WMS.map(([id, name, description, packages]) => ({
    id,
    name,
    description,
    packages,
    kind: "wm",
  })),
].map((item) => ({
  ...item,
  installed: INSTALLED.has(item.id),
  inUse: item.id === IN_USE,
  available: true,
}));

const shells = SHELLS.map(([id, name, repo]) => ({ id, name, repo }));

const SYSTEM = {
  distro: { name: "Arch Linux", family: "arch", packageManager: "pacman", aur: "yay" },
  displayManager: "sddm",
  currentSession: "Plasma",
};

/* Set once the server hands over a real cloud sandbox. While it is null the
   page is the read-only Arch preview it has always been. */
let live = null;

/* ---------- state ---------- */

const state = {
  step: "pick",
  selected: new Set(INSTALLED),
  defaultLogin: null,
  shell: "fiordland",
  dryRun: true,
  plan: null,
  logs: [],
  running: false,
  result: null,
  pendingInstalls: [],
  pendingRemovals: [],
};

const refs = {};

const itemById = (id) => ITEMS.find((entry) => entry.id === id);

/* ---------- plan ---------- */

function buildPlan() {
  const selected = state.selected;
  const steps = [];

  for (const item of ITEMS) {
    const pkgs = item.packages.join(" ");
    if (selected.has(item.id) && !item.installed) {
      steps.push({
        kind: "install",
        title: `Install ${item.name}`,
        detail: `${pkgs} via pacman (official). ${item.description}`,
        cmds: [`sudo pacman -S --needed --noconfirm ${pkgs}`],
      });
    }
    if (item.installed && !item.inUse && !selected.has(item.id)) {
      steps.push({
        kind: "remove",
        title: `Remove ${item.name}`,
        detail: `Unticked, so ${pkgs} and its unused dependencies are purged.`,
        cmds: [`sudo pacman -Rns --noconfirm ${pkgs}`],
      });
    }
  }

  const preset = shells.find((entry) => entry.id === state.shell);
  if (preset && selected.has("hyprland")) {
    steps.push({
      kind: "shell",
      title: "Back up the current Hyprland config",
      detail: "Moves ~/.config/hypr aside with a timestamp so the new shell starts clean.",
      cmds: [
        'if [ -e "$HOME/.config/hypr" ]; then mv "$HOME/.config/hypr" "$HOME/.config/hypr.bak.$(date +%Y%m%d-%H%M%S)"; fi',
      ],
    });
    steps.push({
      kind: "shell",
      title: `Install the ${preset.name} shell`,
      detail: `Clones ${preset.repo} and runs its installer into ~/.config.`,
      cmds: [
        `git clone --depth=1 ${preset.repo} ~/.local/share/desktops/${preset.id}`,
        `cd ~/.local/share/desktops/${preset.id} && bash install.sh`,
      ],
    });
  }

  const loginTarget = state.defaultLogin ? itemById(state.defaultLogin) : null;
  if (loginTarget) {
    const session = loginTarget.id === "kde" ? "plasma" : loginTarget.id;
    steps.push({
      kind: "login",
      title: `Default login: ${loginTarget.name}`,
      detail: "Writes the default session for SDDM.",
      cmds: [
        `sudo bash -lc "install -d -m 0755 /etc/sddm.conf.d && printf '[General]\\\\nSession=%s\\\\n' '${session}' > /etc/sddm.conf.d/99-desktops-session.conf"`,
      ],
    });
  }

  const notes = [];
  if (!steps.length) {
    notes.push(
      "Nothing would change. Tick a desktop to install it, or untick an installed one to remove it.",
    );
  }
  const removed = steps.filter((step) => step.kind === "remove").length;
  if (removed) {
    notes.push(`${removed} installed desktop${removed === 1 ? "" : "s"} would be removed.`);
  }
  notes.push("On a real machine these run through pkexec, which asks for authentication.");

  return { steps, notes };
}

/* ---------- painting ---------- */

const STEPS = [
  ["pick", "pick"],
  ["review", "review"],
  ["apply", "apply"],
  ["done", "done"],
];

function reached(step) {
  return {
    pick: true,
    review: state.plan !== null,
    apply: state.logs.length > 0 || state.result !== null,
    done: state.result !== null,
  }[step];
}

function paint() {
  paintRail();
  paintHead();
  paintBody();
  paintDock();
}

function paintRail() {
  refs.rail.replaceChildren(
    el(
      "button",
      {
        type: "button",
        class: "dp-close",
        title: "Close (Esc)",
        "aria-label": "close desktops",
        onclick: closePage,
      },
      el("span", { html: ICONS.close }),
    ),
    el("div", { class: "dp-brand", text: "◆" }),
    ...STEPS.map(([key, label], index) => {
      const canGo = reached(key);
      const classes = [
        "dp-step",
        state.step === key ? "on" : "",
        reached(key) && state.step !== key ? "done" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return el(
        "button",
        {
          type: "button",
          class: classes,
          dataset: { reach: canGo ? "1" : "0" },
          "aria-current": state.step === key ? "step" : null,
          onclick: () => {
            if (!canGo) return;
            if (key === "review" && !state.plan) {
              void beginReview();
              return;
            }
            state.step = key;
            paint();
          },
        },
        el(
          "span",
          { class: "dp-bubble" },
          reached(key) && state.step !== key ? el("span", { html: ICONS.check }) : String(index + 1),
        ),
        label,
      );
    }),
  );
}

function paintHead() {
  refs.titles.replaceChildren();
  if (state.step === "pick") {
    refs.titles.append(
      el("h1", { class: "dp-title", text: "pick a desktop" }),
      el("p", {
        class: "dp-sub",
        text: "tick what you want installed. anything you untick is removed cleanly.",
      }),
    );
  } else {
    refs.titles.append(
      el("span", { class: "dp-crumb" }, "desktops", el("span", { text: "/" }), el("b", { text: state.step })),
    );
  }

  refs.actions.replaceChildren(
    el("span", {
      class: `dp-chip-preview${live ? " live" : ""}`,
      title: live
        ? `Real ${live.distro.name} machine in a CodeSandbox microVM. Changes are made there, not on your computer.`
        : "Sample system for the browser. Apply stays off until a cloud sandbox is configured.",
      text: live ? `sandbox · ${live.distro.name}` : "preview",
    }),
  );

  const dry = el(
    "button",
    {
      type: "button",
      class: "dp-dry",
      "aria-pressed": String(state.dryRun),
      "aria-label": "dry run",
      disabled: state.running,
      onclick: () => {
        if (state.running) return;
        state.dryRun = !state.dryRun;
        paint();
      },
    },
    el("i"),
    "dry run",
  );
  refs.actions.append(dry);
}

/* The picker is a page, not a window, so closing it means going back to the
   desktop (which is the wallpaper on the os layout). */
function closePage() {
  if (!routeIsDesktops()) return;
  location.hash = "home";
}

function paintBody() {
  const scroll = refs.body;
  scroll.replaceChildren();

  if (state.step === "pick") {
    paintGrid(scroll);
    return;
  }
  if (state.step === "review") {
    paintReview(scroll);
    return;
  }
  if (state.step === "apply") {
    paintConsole(scroll);
    return;
  }
  paintDone(scroll);
}

function paintGrid(scroll) {
  const grid = el("div", { class: "dp-grid" });
  const skins = window.OSDesktopSkins;
  const worn = skins && typeof skins.currentDesktop === "function" ? skins.currentDesktop() : null;

  /* Always offered first, so a picked desktop can be dropped without having
     to remember which one the shell shipped with. */
  const onDefault = !worn;
  grid.append(
    el(
      "div",
      {
        class: `dp-card dp-card-default${onDefault ? " sel" : ""}`,
        role: "button",
        tabindex: "0",
        dataset: { item: "default" },
        title: "The shell's own desktop: the left glass rail and the Abyss accent.",
      },
      el(
        "div",
        { class: "dp-card-top" },
        el("span", { class: "dp-chip", html: onDefault ? ICONS.check : ICONS.chevron }),
        el(
          "div",
          { style: "min-width:0" },
          el("h3", { text: "Abyss (default)" }),
          el(
            "div",
            { class: "dp-meta" },
            el("span", { text: "this shell" }),
            onDefault ? el("span", { class: "dp-status wearing", text: "wearing" }) : null,
          ),
        ),
      ),
      el("p", {
        class: "dp-desc",
        text: "Switch back to the normal desktop: left glass rail, Abyss accent, nothing installed.",
      }),
    ),
  );

  for (const item of ITEMS) {
    const selected = state.selected.has(item.id);
    const classes = [
      "dp-card",
      selected ? "sel" : "",
      item.inUse ? "locked" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const card = el(
      "div",
      {
        class: classes,
        role: "checkbox",
        "aria-checked": String(selected),
        "aria-disabled": String(!item.available),
        tabindex: "0",
        dataset: { item: item.id },
        title: item.inUse ? "This is your live session and cannot be removed." : null,
      },
      el(
        "div",
        { class: "dp-card-top" },
        el("span", { class: "dp-chip", html: selected ? ICONS.check : ICONS.chevron }),
        el(
          "div",
          { style: "min-width:0" },
          el("h3", { text: item.name, title: item.name }),
          el(
            "div",
            { class: "dp-meta" },
            el("span", { text: item.kind === "wm" ? "window manager" : "desktop" }),
            item.inUse
              ? el("span", { class: "dp-status in-use", text: "in use" })
              : item.installed
                ? el("span", { class: "dp-status installed", text: "installed" })
                : null,
            item.id === worn ? el("span", { class: "dp-status wearing", text: "wearing" }) : null,
          ),
        ),
      ),
      el("p", { class: "dp-desc", text: item.description }),
    );

    if (item.id === "hyprland" && selected) {
      const pillRow = el("div", { class: "dp-pills" });
      for (const preset of [...shells, { id: "none", name: "None" }]) {
        const on = state.shell === preset.id;
        pillRow.append(
          el(
            "button",
            {
              type: "button",
              class: `dp-pill${on ? " on" : ""}`,
              "aria-pressed": String(on),
              dataset: { shell: preset.id },
              onclick: () => {
                state.shell = preset.id;
                state.plan = null;
                paint();
              },
            },
            on ? el("span", { html: ICONS.check }) : null,
            preset.name,
          ),
        );
      }
      card.append(el("div", { class: "dp-extra" }, el("small", { text: "shell" }), pillRow));
    }

    if (selected) {
      const isDefault = state.defaultLogin === item.id;
      card.append(
        el(
          "div",
          { class: "dp-extra" },
          el(
            "button",
            {
              type: "button",
              class: `dp-pill${isDefault ? " on" : ""}`,
              "aria-pressed": String(isDefault),
              dataset: { default: item.id },
              onclick: () => {
                state.defaultLogin = isDefault ? null : item.id;
                state.plan = null;
                paint();
              },
            },
            el("span", { html: ICONS.star }),
            "default login",
          ),
        ),
      );
    }

    grid.append(card);
  }
  scroll.append(grid);
}

function paintReview(scroll) {
  const plan = state.plan;
  if (!plan) return;

  const wrap = el(
    "div",
    { class: "dp-review dp-rise" },
    el(
      "div",
      { class: "dp-system" },
      el("span", {}, el("b", { text: SYSTEM.distro.name }), " · ", SYSTEM.distro.packageManager),
      el("span", {}, "display manager: ", el("b", { text: SYSTEM.displayManager })),
      el("span", {}, "running: ", el("b", { text: SYSTEM.currentSession || "no session" })),
      el("span", {}, "action: ", el("b", { text: state.dryRun ? "dry run" : "apply" })),
    ),
  );

  if (!plan.steps.length) {
    wrap.append(
      el("div", { class: "dp-empty", text: "No commands would run. Nothing is added or removed." }),
    );
  }

  for (const step of plan.steps) {
    const card = el(
      "div",
      { class: "dp-plan-step" },
      el(
        "header",
        {},
        el("span", { class: `dp-kind ${step.kind}`, text: step.kind }),
        el("h4", { text: step.title }),
      ),
      el("p", { text: step.detail }),
    );
    for (const cmd of step.cmds) card.append(el("pre", { class: "dp-code", text: cmd }));
    wrap.append(card);
  }

  if (plan.notes.length) {
    wrap.append(el("ul", { class: "dp-notes" }, ...plan.notes.map((note) => el("li", { text: note }))));
  }

  scroll.append(wrap);
}

function paintConsole(scroll) {
  const log = el("div", { class: "dp-log", role: "log", "aria-live": "polite" });
  for (const entry of state.logs) log.append(el("div", { class: entry.kind, text: entry.text }));

  scroll.append(
    el(
      "div",
      { class: "dp-console dp-rise" },
      el(
        "div",
        { class: "dp-console-bar" },
        el("b", { text: state.dryRun ? "dry run" : "apply" }),
        ` · ${SYSTEM.distro.name} · ${state.plan ? state.plan.steps.length : 0} step(s)`,
        state.running ? " · running…" : "",
      ),
      log,
    ),
  );
  log.scrollTop = log.scrollHeight;
}

function paintDone(scroll) {
  const ok = state.result ? state.result.ok : false;
  const ran = state.result ? state.result.ran : 0;

  scroll.append(
    el(
      "div",
      { class: "dp-done dp-rise" },
      el("span", { class: `dp-badge${ok ? "" : " fail"}`, html: ok ? ICONS.check : "!" }),
      el("h2", { text: ok ? (state.dryRun ? "dry run complete" : "finished") : "stopped" }),
      el("p", {
        text: ok
          ? `${ran} command${ran === 1 ? "" : "s"} ${state.dryRun ? "printed" : "run"}. ${state.dryRun ? "Nothing on the machine was changed." : ""}`
          : (state.result && state.result.failed) || "Nothing ran.",
      }),
      el("p", {
        class: "dp-hint",
        text: live
          ? `Ran inside a real ${live.distro.name} machine on CodeSandbox. It is your sandbox, kept for the next visit; the native app in desktops/ applies the same plan to a local Linux box.`
          : "This is the web preview: it reads a sample Arch system and never executes anything. Add CSB_API_KEY on the server to apply for real in a cloud sandbox, or run the native app in desktops/ on Linux through pkexec.",
      }),
    ),
  );
}

function paintDock() {
  refs.dock.replaceChildren(
    el(
      "div",
      { class: "dp-count" },
      el("b", { text: String(state.selected.size) }),
      " selected",
    ),
  );

  const actions = el("div", { class: "dp-actions" });

  if (state.step === "pick") {
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "dp-btn",
          onclick: () => void beginReview(),
        },
        el("span", { html: ICONS.arrow }),
        "review",
      ),
    );
  } else if (state.step === "review") {
    const empty = !state.plan || state.plan.steps.length === 0;
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "dp-btn ghost",
          onclick: () => {
            state.step = "pick";
            paint();
          },
        },
        "back",
      ),
      el(
        "button",
        {
          type: "button",
          class: "dp-btn",
          disabled: empty,
          onclick: () => void runApply(),
        },
        el("span", { html: ICONS.arrow }),
        state.dryRun ? "dry run" : live ? "apply in sandbox" : "apply",
      ),
    );
  } else if (state.step === "apply") {
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "dp-btn",
          disabled: state.running || !state.result,
          onclick: () => {
            state.step = "done";
            paint();
          },
        },
        el("span", { html: ICONS.arrow }),
        "done",
      ),
    );
  } else {
    actions.append(
      el(
        "button",
        {
          type: "button",
          class: "dp-btn",
          onclick: () => {
            state.step = "pick";
            state.plan = null;
            state.logs = [];
            state.result = null;
            paint();
            // Pick up whatever the sandbox now has installed.
            if (live) void syncEnvironment();
          },
        },
        el("span", { html: ICONS.arrow }),
        "pick another",
      ),
    );
  }

  refs.dock.append(actions);
}

/* ---------- actions ---------- */

async function requestPlan() {
  try {
    const response = await fetch("/api/desktops/plan", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        selected: [...state.selected],
        shell: state.shell,
        defaultLogin: state.defaultLogin,
      }),
    });
    const plan = await response.json().catch(() => null);
    if (!response.ok) throw new Error((plan && plan.error) || "The cloud sandbox is unavailable.");
    return plan;
  } catch (error) {
    live = null;
    paint();
    console.warn("Desktops: falling back to the preview plan —", error.message);
    return null;
  }
}

async function beginReview() {
  state.pendingInstalls = [...state.selected].filter((id) => !itemById(id)?.installed);
  state.pendingRemovals = ITEMS.filter((item) => item.installed && !state.selected.has(item.id)).map(
    (item) => item.id,
  );
  state.plan = live ? await requestPlan() : buildPlan();
  if (!state.plan) state.plan = buildPlan();
  state.step = "review";
  paint();
}

async function runApply() {
  if (!state.plan || state.running) return;

  state.step = "apply";
  state.logs = [];
  state.result = null;
  state.running = true;
  paint();

  const log = refs.body.querySelector(".dp-log");
  const push = (kind, text) => {
    state.logs.push({ kind, text });
    if (log) {
      log.append(el("div", { class: kind, text }));
      log.scrollTop = log.scrollHeight;
    }
  };

  const total = state.plan.steps.reduce((n, step) => n + step.cmds.length, 0);
  push("sys", `${SYSTEM.distro.name} · ${state.dryRun ? "dry run" : "apply"} · ${total} command(s)`);

  if (live && !state.dryRun) {
    await runCloudApply(push);
    return;
  }

  if (!state.dryRun) {
    push(
      "fail",
      "The browser page cannot run privileged commands, so nothing was executed.",
    );
    push("note", "Run the native app (desktops/ on Linux) to apply this plan through pkexec.");
    state.result = { ok: false, ran: 0, failed: "Nothing ran in the browser preview." };
    state.running = false;
    paint();
    return;
  }

  let ran = 0;
  for (const step of state.plan.steps) {
    push("step", step.title);
    for (const cmd of step.cmds) {
      for (const line of cmd.split("\n")) push("dry", `$ ${line}`);
      await sleep(140);
      ran += 1;
    }
  }

  push("done", "Dry run complete. Nothing was changed.");
  state.result = { ok: true, ran, failed: null };
  state.running = false;
  paint();
}

/* The real thing: the server runs the same plan inside the visitor's
   CodeSandbox microVM and we stream its log back into this console. */
async function runCloudApply(push) {
  let jobId = null;
  try {
    const response = await fetch("/api/desktops/apply", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        selected: [...state.selected],
        shell: state.shell,
        defaultLogin: state.defaultLogin,
      }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error((data && data.error) || "The cloud sandbox could not start.");
    jobId = data.jobId;
  } catch (error) {
    push("fail", error.message);
    state.result = { ok: false, ran: 0, failed: error.message };
    state.running = false;
    paint();
    return;
  }

  push("note", "Booting the cloud sandbox. The first command can take a minute while apt warms up.");

  let shown = 0;
  let status = "running";
  const deadline = Date.now() + 45 * 60 * 1000;

  while (status === "running" && Date.now() < deadline) {
    await sleep(1200);
    try {
      const response = await fetch("/api/desktops/apply/" + encodeURIComponent(jobId), {
        headers: { accept: "application/json" },
        credentials: "same-origin",
      });
      const job = await response.json().catch(() => null);
      if (!response.ok) throw new Error((job && job.error) || "Lost the cloud sandbox log.");
      const logs = Array.isArray(job.logs) ? job.logs : [];
      for (; shown < logs.length; shown += 1) push(logs[shown].kind, logs[shown].text);
      status = job.status || "running";
      if (status !== "running") {
        state.result = job.result || { ok: status === "done", ran: 0, failed: null };
      }
    } catch (error) {
      push("fail", error.message);
      state.result = { ok: false, ran: 0, failed: error.message };
      status = "failed";
    }
  }

  if (status === "running") {
    push("fail", "The cloud sandbox stopped answering. Its log is above; nothing else was run.");
    state.result = { ok: false, ran: 0, failed: "The cloud sandbox timed out." };
  }

  if (state.result && state.result.ok) wearAppliedDesktop();

  state.running = false;
  state.result = state.result || { ok: false, ran: 0, failed: "Nothing ran." };
  paint();
}

/* The commands changed the machine, so the shell wears that desktop now:
   accent, window frame and titlebar (os/os-desktop-skins.css). */
function wearAppliedDesktop() {
  const skins = window.OSDesktopSkins;
  if (!skins) return;
  const pending = (state.pendingInstalls || []).filter((candidate) => itemById(candidate));
  const id = pending[0] || (state.defaultLogin && itemById(state.defaultLogin) ? state.defaultLogin : null);
  if (id) {
    if (typeof skins.applyDesktop === "function") skins.applyDesktop(id);
    return;
  }
  // Removing the desktop the shell was wearing puts the default look back.
  const worn = typeof skins.currentDesktop === "function" ? skins.currentDesktop() : null;
  if (worn && (state.pendingRemovals || []).includes(worn) && typeof skins.resetDesktop === "function") {
    skins.resetDesktop();
  }
}

/* ---------- live environment ---------- */

async function loadEnvironment() {
  try {
    const response = await fetch("/api/desktops/environment", {
      headers: { accept: "application/json" },
      credentials: "same-origin",
    });
    if (!response.ok) return null;
    const env = await response.json();
    if (!env || !env.distro || !env.distro.family) return null;
    return env;
  } catch {
    return null;
  }
}

/* Swap the sample Arch machine for the real cloud sandbox that answered. */
function adoptEnvironment(env) {
  live = env;
  SYSTEM.distro.name = env.distro.name || "Linux";
  SYSTEM.distro.family = env.distro.family;
  SYSTEM.distro.packageManager = env.distro.packageManager || "";
  SYSTEM.displayManager = env.displayManager || null;
  SYSTEM.currentSession = env.currentSession || null;

  const installed = new Set(env.installed || []);
  for (const item of ITEMS) {
    item.installed = installed.has(item.id);
    item.inUse = false;
    item.note = (env.unavailable && env.unavailable[item.id]) || null;
    item.available = env.available !== false && !item.note;
  }

  state.selected = new Set(installed);
  state.defaultLogin = null;
  state.plan = null;
  state.step = "pick";
}

async function syncEnvironment() {
  const env = await loadEnvironment();
  if (!env) return;
  adoptEnvironment(env);
  paint();
}

/* ---------- events + mount ---------- */

function onKey(event) {
  if (event.key !== " " && event.key !== "Enter") return;
  const card = event.target.closest && event.target.closest(".dp-card");
  if (!card) return;
  event.preventDefault();
  toggleItem(card.dataset.item);
}

function toggleItem(id) {
  if (id === "default") {
    const skins = window.OSDesktopSkins;
    if (skins && typeof skins.resetDesktop === "function") skins.resetDesktop();
    const toast = window.UBGUI && window.UBGUI.toast;
    if (typeof toast === "function") toast("Back to the Abyss desktop", { duration: 3200 });
    state.plan = null;
    paint();
    return;
  }
  const item = itemById(id);
  if (!item || !item.available) return;
  if (state.selected.has(id)) {
    /* The live session cannot be removed, but clicking it should still switch
       the shell to it rather than doing nothing. */
    if (item.inUse) {
      wearSelectedDesktop(id);
      paint();
      return;
    }
    state.selected.delete(id);
    if (state.defaultLogin === id) {
      state.defaultLogin =
        [...state.selected].find((candidate) => itemById(candidate)?.installed) ||
        ITEMS.find((candidate) => candidate.inUse)?.id ||
        null;
    }
  } else {
    state.selected.add(id);
  }
  state.plan = null;
  wearSelectedDesktop(id);
  paint();
}

/* Picking a desktop is also a preview: the shell immediately wears that
   desktop's look (os/os-desktop-skins.css), whether or not a cloud install
   job ever runs. Unticking the desktop being worn falls back to the default
   login or another tick, and an empty pick restores the default shell. */
function wearSelectedDesktop(id) {
  const skins = window.OSDesktopSkins;
  if (!skins) return;
  if (state.selected.has(id)) {
    if (typeof skins.applyDesktop === "function") skins.applyDesktop(id);
    return;
  }
  const worn = typeof skins.currentDesktop === "function" ? skins.currentDesktop() : null;
  if (worn !== id) return;
  const next =
    state.defaultLogin && state.selected.has(state.defaultLogin)
      ? state.defaultLogin
      : [...state.selected].find((candidate) => itemById(candidate));
  if (next && typeof skins.applyDesktop === "function") skins.applyDesktop(next);
  else if (typeof skins.resetDesktop === "function") skins.resetDesktop();
}

function mount(root) {
  if (!root || root.dataset.mounted) return;
  root.dataset.mounted = "1";

  refs.root = root;
  refs.rail = el("aside", { class: "dp-rail", "aria-label": "Steps" });
  refs.titles = el("div", { class: "dp-head-titles" });
  refs.actions = el("div", { class: "dp-head-actions" });
  refs.body = el("div", { class: "dp-scroll" });
  refs.dock = el("footer", { class: "dp-dock" });

  const main = el(
    "div",
    { class: "dp-main" },
    el("div", { class: "dp-rings", "aria-hidden": "true" }),
    el("header", { class: "dp-head" }, refs.titles, refs.actions),
    refs.body,
    refs.dock,
  );
  root.append(el("div", { class: "dp-page" }, refs.rail, main));

  // Click delegation: only the card body toggles, the shell and default-login
  // pills keep their own handlers.
  refs.body.addEventListener("click", (event) => {
    const shell = event.target.closest("[data-shell]");
    if (shell) return;
    const def = event.target.closest("[data-default]");
    if (def) return;
    const card = event.target.closest(".dp-card");
    if (card) toggleItem(card.dataset.item);
  });
  refs.body.addEventListener("keydown", onKey);

  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (!routeIsDesktops()) return;
    event.preventDefault();
    closePage();
  });

  paint();
}

/* The page owns its own route as well as relying on shared/app.js, so a
   cached copy of app.js without the #desktops branch cannot bounce the hash
   back to the home page. */
function routeIsDesktops() {
  return /^#\/?desktops(?:\/|$)/.test(location.hash || "");
}

function syncRoute() {
  if (!routeIsDesktops()) return;
  const view = document.getElementById("v-desktops");
  if (view && view.hidden && typeof window.showView === "function") {
    window.showView("v-desktops");
  }
}

/* Run after the router's own hashchange handler has painted the view it
   picked, so this page wins the frame instead of being hidden by it. */
const syncRouteSoon = () => setTimeout(syncRoute, 0);

function boot() {
  const root = document.getElementById("desktops-root");
  if (root) mount(root);
  void syncEnvironment();
  window.addEventListener("hashchange", syncRouteSoon);
  syncRouteSoon();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

export { mount };
