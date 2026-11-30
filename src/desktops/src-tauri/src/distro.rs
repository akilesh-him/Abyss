use crate::model::Distro;
use std::collections::HashMap;
use std::fs;
use std::process::Command;

fn read_os_release() -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Ok(raw) = fs::read_to_string("/etc/os-release") else {
        return out;
    };
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let value = value
            .trim()
            .trim_matches('"')
            .trim_matches('\'')
            .to_string();
        out.insert(key.trim().to_string(), value);
    }
    out
}

fn has_binary(name: &str) -> bool {
    Command::new("sh")
        .args(["-c", &format!("command -v {name} >/dev/null 2>&1")])
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

pub fn detect() -> Distro {
    if !cfg!(target_os = "linux") {
        return Distro {
            id: std::env::consts::OS.into(),
            id_like: String::new(),
            name: format!("{} (Linux required)", std::env::consts::OS),
            family: "unknown".into(),
            package_manager: "none".into(),
            aur_helper: None,
            is_ubuntu: false,
            is_linux: false,
        };
    }

    let os = read_os_release();
    let id = os.get("ID").cloned().unwrap_or_default().to_lowercase();
    let id_like = os
        .get("ID_LIKE")
        .cloned()
        .unwrap_or_default()
        .to_lowercase();
    let name = os
        .get("PRETTY_NAME")
        .or_else(|| os.get("NAME"))
        .cloned()
        .unwrap_or_else(|| "Linux".into());

    let family = if id == "arch" || id_like.split_whitespace().any(|v| v == "arch") {
        "arch"
    } else if id == "fedora"
        || id == "nobara"
        || id_like
            .split_whitespace()
            .any(|v| v == "fedora" || v == "rhel")
    {
        "fedora"
    } else if id == "debian"
        || id == "ubuntu"
        || id_like
            .split_whitespace()
            .any(|v| v == "debian" || v == "ubuntu")
    {
        "debian"
    } else {
        "unknown"
    };

    let package_manager = match family {
        "arch" => "pacman",
        "fedora" => "dnf",
        "debian" => "apt",
        _ => "none",
    };

    let aur_helper = if family == "arch" {
        if has_binary("yay") {
            Some("yay".into())
        } else if has_binary("paru") {
            Some("paru".into())
        } else {
            None
        }
    } else {
        None
    };

    let is_ubuntu = id == "ubuntu"
        || matches!(
            id.as_str(),
            "linuxmint" | "pop" | "elementary" | "zorin" | "neon" | "kubuntu" | "xubuntu"
        )
        || id_like.split_whitespace().any(|v| v == "ubuntu");

    Distro {
        id,
        id_like,
        name,
        family: family.into(),
        package_manager: package_manager.into(),
        aur_helper,
        is_ubuntu,
        is_linux: true,
    }
}
