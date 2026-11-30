use crate::catalog::{ITEMS, SHELLS};
use crate::distro;
use crate::model::{ItemState, ShellState, SystemState};
use std::env;
use std::fs;
use std::path::Path;
use std::process::Command;

fn which(name: &str) -> bool {
    if cfg!(target_os = "linux") {
        return Command::new("sh")
            .args(["-c", &format!("command -v '{name}' >/dev/null 2>&1")])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
    }
    let Some(paths) = env::var_os("PATH") else {
        return false;
    };
    env::split_paths(&paths).any(|dir| {
        dir.join(name).is_file()
            || dir.join(format!("{name}.exe")).is_file()
            || dir.join(format!("{name}.bat")).is_file()
    })
}

struct SessionEntry {
    stem: String,
    name: String,
    desktops: Vec<String>,
}

fn sessions_in(dir: &str) -> Vec<SessionEntry> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("desktop") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let mut name = String::new();
        let mut desktops: Vec<String> = Vec::new();
        for line in raw.lines() {
            let line = line.trim();
            if let Some(value) = line.strip_prefix("Name=") {
                if name.is_empty() && !line.starts_with("Name[") {
                    name = value.trim().to_string();
                }
            } else if let Some(value) = line.strip_prefix("DesktopNames=") {
                desktops.extend(
                    value
                        .split(';')
                        .map(|v| v.trim().to_lowercase())
                        .filter(|v| !v.is_empty()),
                );
            }
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        if name.is_empty() {
            name = stem.clone();
        }
        out.push(SessionEntry {
            stem,
            name,
            desktops,
        });
    }
    out
}

fn all_sessions() -> Vec<SessionEntry> {
    let mut out = sessions_in("/usr/share/xsessions");
    out.extend(sessions_in("/usr/share/wayland-sessions"));
    out.extend(sessions_in("/usr/local/share/xsessions"));
    out.extend(sessions_in("/usr/local/share/wayland-sessions"));
    out
}

fn desktop_env() -> String {
    [
        "XDG_CURRENT_DESKTOP",
        "XDG_SESSION_DESKTOP",
        "DESKTOP_SESSION",
    ]
    .iter()
    .filter_map(|key| env::var(key).ok())
    .collect::<Vec<_>>()
    .join(":")
    .to_lowercase()
}

fn entry_matches(entry: &SessionEntry, keywords: &[&str]) -> bool {
    let stem = entry.stem.to_lowercase();
    let name = entry.name.to_lowercase();
    keywords.iter().any(|kw| {
        stem.contains(kw) || name.contains(kw) || entry.desktops.iter().any(|d| d.contains(kw))
    })
}

fn detect_display_manager() -> Option<String> {
    for (binary, label) in [
        ("sddm", "sddm"),
        ("gdm3", "gdm"),
        ("gdm", "gdm"),
        ("lightdm", "lightdm"),
    ] {
        if which(binary) || Path::new(&format!("/usr/sbin/{binary}")).exists() {
            return Some(label.to_string());
        }
    }
    None
}

pub fn inspect() -> SystemState {
    let distro = distro::detect();
    let sessions = all_sessions();
    let current = desktop_env();
    let display_manager = if distro.is_linux {
        detect_display_manager()
    } else {
        None
    };

    let items = ITEMS
        .iter()
        .map(|def| {
            let session = sessions
                .iter()
                .find(|s| entry_matches(s, def.sessions))
                .map(|s| s.stem.clone());
            let installed = def.binaries.iter().any(|b| which(b)) || session.is_some();
            let in_use = def.sessions.iter().any(|kw| current.contains(kw))
                || session
                    .as_deref()
                    .map(|stem| current.contains(&stem.to_lowercase()))
                    .unwrap_or(false);
            let (available, source, note) = availability(def.id, &distro);
            ItemState {
                id: def.id.into(),
                name: def.name.into(),
                kind: def.kind.into(),
                description: def.description.into(),
                available,
                installed,
                in_use,
                packages: crate::plan::packages_for(def.id, &distro),
                source: source.into(),
                note,
                session_id: session.unwrap_or_else(|| def.login_session.into()),
            }
        })
        .collect();

    let shells = SHELLS
        .iter()
        .map(|s| ShellState {
            id: s.id.into(),
            name: s.name.into(),
            repo: s.repo.into(),
        })
        .collect();

    SystemState {
        distro,
        items,
        shells,
        current_session: if current.is_empty() {
            "unknown".into()
        } else {
            current
        },
        display_manager,
        session_list: sessions.into_iter().map(|s| s.name).collect(),
    }
}

/// Whether the item can be installed on this distro, how it is sourced, and
/// any caveat worth showing on the card.
fn availability(id: &str, d: &crate::model::Distro) -> (bool, &'static str, Option<String>) {
    if !d.is_linux {
        return (
            false,
            "unsupported",
            Some("Linux only. Run the app on the machine you want to configure.".into()),
        );
    }
    match d.family.as_str() {
        "arch" => (true, "pacman", None),
        "fedora" => match id {
            "cosmic" => (true, "copr", None),
            "hyprland" => (true, "copr", None),
            "niri" => (true, "copr", None),
            "qtile" => (true, "copr", None),
            _ => (true, "dnf", None),
        },
        "debian" => match id {
            "cosmic" => (true, "repo", None),
            "deepin" if !d.is_ubuntu => (
                false,
                "ppa",
                Some("The ubuntudde PPA only targets Ubuntu.".into()),
            ),
            "deepin" => (true, "ppa", None),
            "hyprland" if !d.is_ubuntu => (
                true,
                "source",
                Some("No Debian package: builds from source with meson and ninja.".into()),
            ),
            "hyprland" => (true, "ppa", None),
            "niri" => (
                true,
                "cargo",
                Some("Installs with cargo from the upstream git repository.".into()),
            ),
            _ => (true, "apt", None),
        },
        _ => (
            false,
            "unsupported",
            Some("This distribution is not in the repository matrix yet.".into()),
        ),
    }
}
