use crate::catalog::{item, shell, ITEMS};
use crate::model::{Cmd, Distro, Plan, PlanStep, Selection, SystemState};
use std::collections::HashSet;

fn pkgs(values: &[&str]) -> Vec<String> {
    values.iter().map(|v| v.to_string()).collect()
}

/// Exact package names for one item on the detected distribution.
pub fn packages_for(id: &str, d: &Distro) -> Vec<String> {
    match d.family.as_str() {
        "arch" => match id {
            "kde" => pkgs(&["plasma-meta"]),
            "gnome" => pkgs(&["gnome"]),
            "cosmic" => pkgs(&["cosmic"]),
            "xfce" => pkgs(&["xfce4", "xfce4-goodies"]),
            "cinnamon" => pkgs(&["cinnamon"]),
            "budgie" => pkgs(&["budgie-desktop"]),
            "mate" => pkgs(&["mate", "mate-extra"]),
            "lxqt" => pkgs(&["lxqt"]),
            "deepin" => pkgs(&["deepin", "deepin-extra"]),
            "enlightenment" => pkgs(&["enlightenment"]),
            "lxde" => pkgs(&["lxde"]),
            "hyprland" => pkgs(&["hyprland"]),
            "niri" => pkgs(&["niri"]),
            "sway" => pkgs(&["sway"]),
            "labwc" => pkgs(&["labwc"]),
            "i3" => pkgs(&["i3-wm"]),
            "bspwm" => pkgs(&["bspwm", "sxhkd"]),
            "awesome" => pkgs(&["awesome"]),
            "qtile" => pkgs(&["qtile"]),
            "xmonad" => pkgs(&["xmonad", "xmonad-contrib"]),
            _ => Vec::new(),
        },
        "fedora" => match id {
            "kde" => pkgs(&["@kde-desktop-environment"]),
            "gnome" => pkgs(&["@gnome-desktop"]),
            "cosmic" => pkgs(&["cosmic-desktop"]),
            "xfce" => pkgs(&["@xfce-desktop-environment"]),
            "cinnamon" => pkgs(&["@cinnamon-desktop-environment"]),
            "budgie" => pkgs(&["@budgie-desktop-environment"]),
            "mate" => pkgs(&["@mate-desktop-environment"]),
            "lxqt" => pkgs(&["@lxqt-desktop-environment"]),
            "deepin" => pkgs(&["@deepin-desktop-environment"]),
            "enlightenment" => pkgs(&["enlightenment"]),
            "lxde" => pkgs(&["@lxde-desktop-environment"]),
            "hyprland" => pkgs(&["hyprland"]),
            "niri" => pkgs(&["niri"]),
            "sway" => pkgs(&["sway"]),
            "labwc" => pkgs(&["labwc"]),
            "i3" => pkgs(&["i3"]),
            "bspwm" => pkgs(&["bspwm", "sxhkd"]),
            "awesome" => pkgs(&["awesome"]),
            "qtile" => pkgs(&["qtile"]),
            "xmonad" => pkgs(&["xmonad"]),
            _ => Vec::new(),
        },
        "debian" => match id {
            "kde" => pkgs(&["kde-plasma-desktop"]),
            "gnome" => pkgs(&[if d.is_ubuntu {
                "ubuntu-desktop"
            } else {
                "task-gnome-desktop"
            }]),
            "cosmic" => pkgs(&["cosmic-session"]),
            "xfce" => pkgs(&["xfce4", "xfce4-goodies"]),
            "cinnamon" => pkgs(&["cinnamon-desktop-environment"]),
            "budgie" => pkgs(&[if d.is_ubuntu {
                "ubuntu-budgie-desktop"
            } else {
                "budgie-desktop"
            }]),
            "mate" => pkgs(&[if d.is_ubuntu {
                "ubuntu-mate-desktop"
            } else {
                "mate-desktop-environment"
            }]),
            "lxqt" => pkgs(&["lxqt"]),
            "deepin" => pkgs(&["ubuntudde-dde"]),
            "enlightenment" => pkgs(&["enlightenment"]),
            "lxde" => pkgs(&["lxde"]),
            "hyprland" => pkgs(&["hyprland"]),
            "niri" => pkgs(&["niri"]),
            "sway" => pkgs(&["sway"]),
            "labwc" => pkgs(&["labwc"]),
            "i3" => pkgs(&["i3"]),
            "bspwm" => pkgs(&["bspwm", "sxhkd"]),
            "awesome" => pkgs(&["awesome"]),
            "qtile" => pkgs(&["qtile"]),
            "xmonad" => pkgs(&["xmonad"]),
            _ => Vec::new(),
        },
        _ => Vec::new(),
    }
}

fn install_cmd(packages: &[String], d: &Distro) -> Option<Cmd> {
    if packages.is_empty() {
        return None;
    }
    let mut args: Vec<String> = match d.family.as_str() {
        "arch" => ["-S", "--needed", "--noconfirm"]
            .iter()
            .map(|v| v.to_string())
            .collect(),
        "fedora" => ["install", "-y"].iter().map(|v| v.to_string()).collect(),
        "debian" => ["install", "-y"].iter().map(|v| v.to_string()).collect(),
        _ => return None,
    };
    args.extend(packages.iter().cloned());
    let program = match d.family.as_str() {
        "arch" => "pacman",
        "fedora" => "dnf",
        "debian" => "apt-get",
        _ => return None,
    };
    Some(Cmd::with_args(program, args, true))
}

fn remove_commands(packages: &[String], d: &Distro) -> Vec<Cmd> {
    if packages.is_empty() {
        return Vec::new();
    }
    match d.family.as_str() {
        "arch" => {
            let mut args = vec!["-Rns".to_string(), "--noconfirm".to_string()];
            args.extend(packages.iter().cloned());
            vec![Cmd::with_args("pacman", args, true)]
        }
        "fedora" => {
            let mut args = vec![
                "remove".to_string(),
                "-y".to_string(),
                "--setopt=clean_requirements_on_remove=True".to_string(),
            ];
            args.extend(packages.iter().cloned());
            vec![Cmd::with_args("dnf", args, true)]
        }
        "debian" => {
            let mut purge = vec!["purge".to_string(), "-y".to_string()];
            purge.extend(packages.iter().cloned());
            vec![
                Cmd::with_args("apt-get", purge, true),
                Cmd::new("apt-get", &["autoremove", "--purge", "-y"], true),
            ]
        }
        _ => Vec::new(),
    }
}

struct RepoSpec {
    label: String,
    detail: String,
    commands: Vec<Cmd>,
}

fn repo_for(id: &str, d: &Distro) -> Option<RepoSpec> {
    if d.family == "fedora" {
        let repo = match id {
            "cosmic" => "ryanabx/cosmic-epoch",
            "hyprland" => "solopasha/hyprland",
            "niri" => "yalter/niri",
            "qtile" => "frostyx/qtile",
            _ => return None,
        };
        return Some(RepoSpec {
            label: format!("COPR {repo}"),
            detail: "Fedora COPR repositories are enabled before the package is installed.".into(),
            commands: vec![Cmd::new("dnf", &["copr", "enable", "-y", repo], true)],
        });
    }

    if d.family != "debian" {
        return None;
    }

    match id {
        "cosmic" => Some(RepoSpec {
            label: "System76 apt repository".into(),
            detail: "Adds apt.pop-os.org/release with a signed key, then installs cosmic-session."
                .into(),
            commands: vec![Cmd::script(
                "set -e
install -d -m 0755 /etc/apt/keyrings
apt-get install -y curl gnupg
curl -fsSL https://apt.pop-os.org/pop-os.gpg | gpg --dearmor --yes -o /etc/apt/keyrings/pop-os.gpg
. /etc/os-release
echo \"deb [signed-by=/etc/apt/keyrings/pop-os.gpg] https://apt.pop-os.org/release ${VERSION_CODENAME} main\" > /etc/apt/sources.list.d/pop-os.list
apt-get update -y",
                true,
            )],
        }),
        "deepin" if d.is_ubuntu => Some(RepoSpec {
            label: "PPA ppa:ubuntudde-dev/stable".into(),
            detail: "The UbuntuDDE PPA provides the deepin desktop packages.".into(),
            commands: vec![Cmd::script(
                "set -e
apt-get install -y software-properties-common
add-apt-repository -y ppa:ubuntudde-dev/stable
apt-get update -y",
                true,
            )],
        }),
        "hyprland" if d.is_ubuntu => Some(RepoSpec {
            label: "PPA ppa:cppiber/hyprland".into(),
            detail: "The cppiber PPA packages Hyprland for Ubuntu releases.".into(),
            commands: vec![Cmd::script(
                "set -e
apt-get install -y software-properties-common
add-apt-repository -y ppa:cppiber/hyprland
apt-get update -y",
                true,
            )],
        }),
        _ => None,
    }
}

/// Items that are not installed through the package manager at all.
fn special_install(id: &str, d: &Distro) -> Option<Cmd> {
    if d.family == "debian" && id == "niri" {
        return Some(Cmd::script(
            "if ! command -v cargo >/dev/null 2>&1; then
  echo 'Rust toolchain not found. Install rustup first: https://rustup.rs' >&2
  exit 1
fi
cargo install --git https://github.com/YaLTeR/niri.git --locked",
            false,
        ));
    }
    if d.family == "debian" && id == "hyprland" && !d.is_ubuntu {
        return Some(Cmd::script(
            "set -e
apt-get install -y git meson ninja-build cmake g++ pkg-config libwayland-dev libxkbcommon-dev libinput-dev libdrm-dev libgbm-dev libpixman-1-dev libseat-dev libudev-dev libxcb1-dev libxcb-render0-dev libxcb-xfixes0-dev libxcb-icccm4-dev libxcb-composite0-dev libxcb-res0-dev
rm -rf /tmp/hyprland-build
git clone --depth=1 https://github.com/hyprwm/Hyprland /tmp/hyprland-build
cd /tmp/hyprland-build
meson setup build --buildtype=release
ninja -C build
ninja -C build install",
            true,
        ));
    }
    None
}

fn source_label(id: &str, d: &Distro) -> String {
    if let Some(repo) = repo_for(id, d) {
        return repo.label;
    }
    match d.family.as_str() {
        "arch" => {
            if d.aur_helper.is_some() {
                "pacman (official)".into()
            } else {
                "pacman (official)".into()
            }
        }
        "fedora" => "dnf (official)".into(),
        "debian" => "apt (official)".into(),
        _ => "unsupported".into(),
    }
}

pub fn build(selection: &Selection, d: &Distro, st: &SystemState) -> Plan {
    let mut steps: Vec<PlanStep> = Vec::new();
    let mut notes: Vec<String> = Vec::new();
    let selected: HashSet<&str> = selection.selected.iter().map(|s| s.as_str()).collect();
    let mut repo_seen: HashSet<String> = HashSet::new();

    let mut adds: Vec<&str> = Vec::new();
    let mut unavailable: Vec<String> = Vec::new();
    for def in ITEMS.iter().filter(|i| selected.contains(i.id)) {
        let Some(state) = st.items.iter().find(|s| s.id == def.id) else {
            continue;
        };
        if state.installed {
            continue;
        }
        if !state.available {
            unavailable.push(match &state.note {
                Some(note) => format!("{}: {note}", def.name),
                None => format!("{}: not available on this distribution.", def.name),
            });
            continue;
        }
        adds.push(def.id);
    }

    let removes: Vec<String> = st
        .items
        .iter()
        .filter(|s| s.installed && !s.in_use && !selected.contains(s.id.as_str()))
        .map(|s| s.id.clone())
        .collect();

    for id in &adds {
        if let Some(repo) = repo_for(id, d) {
            if repo_seen.insert(repo.label.clone()) {
                steps.push(PlanStep {
                    key: format!("repo-{}", repo.label),
                    title: format!("Enable {}", repo.label),
                    detail: repo.detail,
                    kind: "repo".into(),
                    commands: repo.commands,
                    notes: Vec::new(),
                });
            }
        }
    }

    for id in &adds {
        let Some(def) = item(id) else { continue };
        let mut commands = Vec::new();
        if let Some(special) = special_install(id, d) {
            commands.push(special);
        } else {
            let packages = packages_for(id, d);
            if let Some(cmd) = install_cmd(&packages, d) {
                commands.push(cmd);
            }
        }
        steps.push(PlanStep {
            key: format!("install-{id}"),
            title: format!("Install {}", def.name),
            detail: format!(
                "{} via {}. {}",
                packages_for(id, d).join(" "),
                source_label(id, d),
                def.description
            ),
            kind: "install".into(),
            commands,
            notes: Vec::new(),
        });
    }

    for id in &removes {
        let Some(state) = st.items.iter().find(|s| &s.id == id) else {
            continue;
        };
        let commands = remove_commands(&state.packages, d);
        if commands.is_empty() {
            continue;
        }
        steps.push(PlanStep {
            key: format!("remove-{id}"),
            title: format!("Remove {}", state.name),
            detail: format!(
                "Unticked, so {} and its unused dependencies are purged.",
                state.packages.join(" ")
            ),
            kind: "remove".into(),
            commands,
            notes: vec!["Application data in your home directory is left untouched.".into()],
        });
    }

    let shell_id = selection.shell.as_deref().unwrap_or("");
    let hyprland_selected = selected.contains("hyprland");
    if !shell_id.is_empty() && shell_id != "none" {
        if let Some(preset) = shell(shell_id) {
            if !hyprland_selected {
                notes.push(format!(
                    "{} is a Hyprland shell, so it is skipped because Hyprland is not ticked.",
                    preset.name
                ));
            } else {
                steps.push(PlanStep {
                    key: "shell-backup".into(),
                    title: "Back up the current Hyprland config".into(),
                    detail:
                        "Moves ~/.config/hypr aside with a timestamp so the new shell starts clean."
                            .into(),
                    kind: "shell".into(),
                    commands: vec![Cmd::script(
                        "if [ -e \"$HOME/.config/hypr\" ]; then
  backup=\"$HOME/.config/hypr.bak.$(date +%Y%m%d-%H%M%S)\"
  mv \"$HOME/.config/hypr\" \"$backup\"
  echo \"Backed up ~/.config/hypr to $backup\"
fi",
                        false,
                    )],
                    notes: Vec::new(),
                });
                steps.push(PlanStep {
                    key: format!("shell-{shell_id}"),
                    title: format!("Install the {} shell", preset.name),
                    detail: format!("Clones {} and runs its installer into ~/.config.", preset.repo),
                    kind: "shell".into(),
                    commands: vec![Cmd::script(&shell_install_script(shell_id, preset.repo), false)],
                    notes: vec![
                        "Shell installers can ask questions. If one stops waiting for input, run it from a terminal.".into(),
                    ],
                });
            }
        }
    }

    let default_item = selection
        .default_login
        .as_deref()
        .and_then(|id| st.items.iter().find(|s| s.id == id));
    if let Some(target) = default_item {
        if selected.contains(target.id.as_str()) || target.in_use {
            steps.push(login_step(target, st.display_manager.as_deref(), d));
        }
    }

    for entry in &unavailable {
        notes.push(format!("Skipped {entry}"));
    }

    if adds.is_empty() && removes.is_empty() && steps.is_empty() {
        notes.push("Nothing would change. Tick a desktop to install it, or untick an installed one to remove it.".into());
    }

    notes.push(
        "Privileged commands are executed through pkexec and will ask for authentication.".into(),
    );
    if !removes.is_empty() {
        notes.push(format!(
            "{} installed desktop{} will be removed.",
            removes.len(),
            if removes.len() == 1 { "" } else { "s" }
        ));
    }

    Plan {
        distro: d.clone(),
        steps,
        notes,
    }
}

fn shell_install_script(id: &str, repo: &str) -> String {
    format!(
        "set -e
dest=\"$HOME/.local/share/desktops/{id}\"
mkdir -p \"$HOME/.local/share/desktops\"
if [ ! -d \"$dest/.git\" ]; then
  git clone --depth=1 {repo} \"$dest\"
else
  git -C \"$dest\" pull --ff-only || true
fi
if [ -f \"$dest/install.sh\" ]; then
  cd \"$dest\" && bash install.sh
elif [ -f \"$dest/setup.sh\" ]; then
  cd \"$dest\" && bash setup.sh
elif [ -f \"$dest/install\" ]; then
  cd \"$dest\" && bash install
elif [ -d \"$dest/hypr\" ]; then
  mkdir -p \"$HOME/.config\"
  cp -rT \"$dest/hypr\" \"$HOME/.config/hypr\"
  echo \"Copied the hypr config from $dest\"
else
  echo \"No installer script found in $dest; the repository was cloned for manual setup.\" >&2
  exit 1
fi"
    )
}

fn login_step(target: &crate::model::ItemState, dm: Option<&str>, d: &Distro) -> PlanStep {
    let session = &target.session_id;
    let title = format!("Default login: {}", target.name);
    let mut notes = vec!["Takes effect after logging out or rebooting.".into()];

    let (detail, commands) = match dm {
        Some("sddm") => (
            "Writes the default session for SDDM.".to_string(),
            vec![Cmd::script(
                &format!(
                    "set -e
install -d -m 0755 /etc/sddm.conf.d
printf '[General]\\nSession=%s\\n' '{session}' > /etc/sddm.conf.d/99-desktops-session.conf"
                ),
                true,
            )],
        ),
        Some("gdm") => (
            "Writes XSession for your user in AccountsService so GDM preselects it.".to_string(),
            vec![Cmd::script(
                &format!(
                    "set -e
user=\"${{SUDO_USER:-$USER}}\"
file=\"/var/lib/AccountsService/users/$user\"
install -d -m 0755 /var/lib/AccountsService/users
if [ -f \"$file\" ] && grep -q '^XSession=' \"$file\"; then
  sed -i 's|^XSession=.*|XSession={session}|' \"$file\"
elif [ -f \"$file\" ]; then
  sed -i '/^\\[User\\]/a XSession={session}' \"$file\"
else
  printf '[User]\\nXSession={session}\\n' > \"$file\"
fi"
                ),
                true,
            )],
        ),
        Some("lightdm") => (
            "Writes a drop-in that sets the default LightDM session.".to_string(),
            vec![Cmd::script(
                &format!(
                    "set -e
install -d -m 0755 /etc/lightdm/lightdm.conf.d
printf '[Seat:*]\\nuser-session=%s\\n' '{session}' > /etc/lightdm/lightdm.conf.d/99-desktops-session.conf"
                ),
                true,
            )],
        ),
        _ => (
            "No supported display manager was found.".to_string(),
            Vec::new(),
        ),
    };

    if commands.is_empty() {
        notes.push(format!(
            "Pick {} ({session}) manually from the login screen.",
            target.name
        ));
    } else if d.family == "arch" {
        notes.push("If SDDM is not installed, pacman may still use its built-in default.".into());
    }

    PlanStep {
        key: format!("login-{}", target.id),
        title,
        detail,
        kind: "login".into(),
        commands,
        notes,
    }
}

#[cfg(test)]
mod tests;
