# Desktops

A small Linux desktop installer and cleaner. Pick the desktop environments and window managers
you want, review the exact repository and package changes, then apply them with live logs. Anything
you untick is removed cleanly, and the session you are currently running can never be removed.

Built with **Tauri 2 + React + Tailwind CSS**. The system inspection, repository matrix, and command
runner live in Rust (`src-tauri/`); the UI is a single React app.

## What it does

- Reads `/etc/os-release` and maps `ID`/`ID_LIKE` onto one of three repository families.
- Detects installed and running sessions from `/usr/share/xsessions`, `/usr/share/wayland-sessions`,
  `XDG_CURRENT_DESKTOP`, `XDG_SESSION_DESKTOP`, `DESKTOP_SESSION`, and desktop binaries in `PATH`.
- Builds a reviewable plan: repository setup, install commands, clean purge commands for unticked
  items, Hyprland shell git steps, and display-manager default-session changes.
- Executes privileged commands through `pkexec`, streaming stdout/stderr into the app.
- **Dry run is on by default**: every command is printed and nothing is executed.

## Repository matrix

| Family | Package tool | Third-party repositories |
| --- | --- | --- |
| Arch | `pacman` (`yay`/`paru` detected) | none needed, everything is official |
| Fedora | `dnf` | COPR: `ryanabx/cosmic-epoch`, `solopasha/hyprland`, `yalter/niri`, `frostyx/qtile` |
| Debian | `apt` | System76 repo for COSMIC, `ppa:ubuntudde-dev/stable` for Deepin, `ppa:cppiber/hyprland` for Hyprland, `cargo install` for niri |

Debian falls back to a meson/ninja source build for Hyprland. The Deepin PPA is Ubuntu-only, so the
card is marked unavailable on pure Debian instead of running a command that cannot work.

Removal always uses the family's clean purge command: `pacman -Rns`, `dnf remove
--setopt=clean_requirements_on_remove=True`, or `apt purge` followed by `apt autoremove --purge`.

## Hyprland shells

When Hyprland is selected, the card expands with the shell presets: Fiordland Shell, Noctalia, Dux
Shell, Caelestia, Illogical-Impulse, HyDE, ML4W, JaKooLit, and None. Choosing one moves the existing
`~/.config/hypr` aside with a timestamp, clones the preset into
`~/.local/share/desktops/<preset>`, and runs its installer into `~/.config`. Installers that ask
questions need a terminal; the app tells you when that happens.

## Running it

Requirements:

- Node 18+ and npm
- Rust (stable) and Cargo
- Linux build dependencies for Tauri, for example on Debian/Ubuntu:
  `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev patchelf libayatana-appindicator3-dev build-essential`
  (see the Tauri prerequisites page for other distributions)

```bash
npm install
npm run tauri dev      # run the desktop app
npm run tauri build    # build a bundle for this machine
```

`npm run dev` opens a browser preview with sample data. It is useful for UI work, but the real
detector only runs inside Tauri on Linux.

## On the Abyss site

`#desktops` in the portal serves the same picker from `desktops-page/` (`desktops-page.mjs` and
`desktops-page.css`, no nav entry).

With `CSB_API_KEY` set, the page applies for real: `desktops-sandbox.mjs` creates (or resumes) a
CodeSandbox microVM, reads its `/etc/os-release`, and builds the same plan the native app would for
that distribution. Review lists the real commands, and turning dry run off runs them in that
machine while the output streams back into the console. The visitor's own sandbox is used when they
are signed in, and one shared sandbox otherwise; `DESKTOPS_SANDBOX_LIMIT` caps how many are kept.
`DESKTOPS_SANDBOX_TEMPLATE` can point at a newer template than the default Universal image.

Without the key the page is a read-only preview on a sample Arch system and says so.

When an apply succeeds, the portal shell also wears the chosen desktop's look:
`os/os-desktop-skins.mjs` sets `body[data-desktop="<id>"]` and `os/os-desktop-skins.css` re-tunes
the accent, window frame and titlebar for KDE, GNOME, COSMIC, Xfce, Cinnamon, Budgie, MATE, LXQt,
LXDE, Deepin, Enlightenment, Hyprland and the tiling window managers. The choice is remembered in
localStorage.

The library crate is `rlib` only. The app configures a Linux machine, so it has no mobile targets,
and dropping the mobile `staticlib`/`cdylib` artifacts keeps desktop builds simpler.

## Tests

```bash
cd src-tauri
cargo test
```

The planner tests in `src-tauri/src/plan/tests.rs` cover the decisions that matter before anything
touches the system: only newly ticked items are installed, unticked items are purged, the desktop in
use is never removed, unavailable items are skipped instead of running a broken command, repository
steps come before installs, shell steps require Hyprland, and default-login steps match the detected
display manager.

They need a linker that can produce a normal Rust binary. On Windows that means the MSVC build tools
(the Tauri default) or a working MinGW toolchain; see `src-tauri/README-windows.md`.

## Safety notes

- The live session card is locked and cannot be unticked, in the UI and again in the Rust planner.
- Removing a desktop uninstalls its packages; files in your home directory are left alone.
- Default-login changes write a small drop-in file for SDDM, GDM (AccountsService), or LightDM.
- Review the plan before turning dry run off. Some shell installers and source builds take a while
  and may install their own dependencies.
