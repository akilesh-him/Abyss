use super::*;
use crate::model::{ItemState, SystemState};

fn distro(family: &str, is_ubuntu: bool) -> Distro {
    Distro {
        id: family.into(),
        id_like: String::new(),
        name: "Test Linux".into(),
        family: family.into(),
        package_manager: family.into(),
        aur_helper: None,
        is_ubuntu,
        is_linux: true,
    }
}

fn state(d: &Distro, installed: &[&str], in_use: &[&str], dm: Option<&str>) -> SystemState {
    SystemState {
        distro: d.clone(),
        items: ITEMS
            .iter()
            .map(|def| ItemState {
                id: def.id.into(),
                name: def.name.into(),
                kind: def.kind.into(),
                description: def.description.into(),
                available: true,
                installed: installed.contains(&def.id),
                in_use: in_use.contains(&def.id),
                packages: packages_for(def.id, d),
                source: String::new(),
                note: None,
                session_id: def.login_session.into(),
            })
            .collect(),
        shells: Vec::new(),
        current_session: "test".into(),
        display_manager: dm.map(|v| v.to_string()),
        session_list: Vec::new(),
    }
}

fn selection(items: &[&str], shell: Option<&str>, login: Option<&str>) -> Selection {
    Selection {
        selected: items.iter().map(|v| v.to_string()).collect(),
        shell: shell.map(|v| v.to_string()),
        default_login: login.map(|v| v.to_string()),
    }
}

fn keys(plan: &Plan) -> Vec<&str> {
    plan.steps.iter().map(|s| s.key.as_str()).collect()
}

fn commands(plan: &Plan) -> String {
    plan.steps
        .iter()
        .flat_map(|s| s.commands.iter().map(|c| c.display.clone()))
        .collect::<Vec<_>>()
        .join("\n")
}

fn has_note(plan: &Plan, needle: &str) -> bool {
    plan.notes.iter().any(|n| n.contains(needle))
}

#[test]
fn only_newly_ticked_items_are_installed() {
    let d = distro("arch", false);
    let st = state(&d, &["kde"], &["kde"], Some("sddm"));
    let plan = build(&selection(&["kde", "gnome"], None, None), &d, &st);

    assert_eq!(keys(&plan), vec!["install-gnome"]);
    assert!(commands(&plan).contains("pacman -S --needed --noconfirm gnome"));
}

#[test]
fn unticked_installed_items_are_purged() {
    let d = distro("arch", false);
    let st = state(&d, &["kde", "xfce"], &["kde"], Some("sddm"));
    let plan = build(&selection(&["kde"], None, None), &d, &st);

    assert_eq!(keys(&plan), vec!["remove-xfce"]);
    assert!(commands(&plan).contains("pacman -Rns --noconfirm xfce4 xfce4-goodies"));
    assert!(has_note(&plan, "1 installed desktop will be removed"));
}

#[test]
fn the_desktop_in_use_is_never_removed() {
    let d = distro("arch", false);
    let st = state(&d, &["kde"], &["kde"], Some("sddm"));
    let plan = build(&selection(&[], None, None), &d, &st);

    assert!(keys(&plan).is_empty(), "keys: {:?}", keys(&plan));
    assert!(has_note(&plan, "Nothing would change"));
}

#[test]
fn unavailable_items_are_skipped_with_a_note() {
    let d = distro("debian", false);
    let mut st = state(&d, &[], &[], Some("gdm"));
    for item in &mut st.items {
        if item.id == "deepin" {
            item.available = false;
            item.note = Some("The ubuntudde PPA only targets Ubuntu.".into());
        }
    }

    let plan = build(&selection(&["deepin"], None, None), &d, &st);

    assert!(plan.steps.is_empty(), "keys: {:?}", keys(&plan));
    assert!(has_note(&plan, "Skipped Deepin"));
    assert!(!commands(&plan).contains("apt-get install"));
}

#[test]
fn fedora_enables_the_copr_before_installing() {
    let d = distro("fedora", false);
    let st = state(&d, &[], &[], Some("gdm"));
    let plan = build(&selection(&["cosmic"], None, None), &d, &st);

    assert_eq!(
        keys(&plan),
        vec!["repo-COPR ryanabx/cosmic-epoch", "install-cosmic"]
    );
    let commands = commands(&plan);
    assert!(commands.contains("dnf copr enable -y ryanabx/cosmic-epoch"));
    assert!(commands.contains("dnf install -y cosmic-desktop"));
}

#[test]
fn ubuntu_enables_the_deepin_ppa() {
    let d = distro("debian", true);
    let st = state(&d, &[], &[], Some("gdm"));
    let plan = build(&selection(&["deepin"], None, None), &d, &st);

    assert!(keys(&plan)[0].starts_with("repo-PPA ppa:ubuntudde-dev/stable"));
    let commands = commands(&plan);
    assert!(commands.contains("add-apt-repository -y ppa:ubuntudde-dev/stable"));
    assert!(commands.contains("apt-get install -y ubuntudde-dde"));
}

#[test]
fn debian_hyprland_builds_from_source() {
    let d = distro("debian", false);
    let st = state(&d, &[], &[], Some("gdm"));
    let plan = build(&selection(&["hyprland"], None, None), &d, &st);

    assert_eq!(keys(&plan), vec!["install-hyprland"]);
    assert!(commands(&plan).contains("meson setup build --buildtype=release"));
    assert!(!commands(&plan).contains("apt-get install -y hyprland"));
}

#[test]
fn debian_niri_uses_cargo_instead_of_apt() {
    let d = distro("debian", false);
    let st = state(&d, &[], &[], Some("gdm"));
    let plan = build(&selection(&["niri"], None, None), &d, &st);

    assert_eq!(plan.steps.len(), 1);
    assert_eq!(plan.steps[0].commands.len(), 1);
    assert_eq!(plan.steps[0].commands[0].program, "bash");
    assert!(commands(&plan).contains("cargo install --git https://github.com/YaLTeR/niri.git"));
}

#[test]
fn a_hyprland_shell_adds_a_backup_and_an_install_step() {
    let d = distro("arch", false);
    let st = state(&d, &[], &[], Some("sddm"));
    let plan = build(&selection(&["hyprland"], Some("fiordland"), None), &d, &st);

    assert_eq!(
        keys(&plan),
        vec!["install-hyprland", "shell-backup", "shell-fiordland"]
    );
    let commands = commands(&plan);
    assert!(commands.contains("mv \"$HOME/.config/hypr\""));
    assert!(commands.contains("git clone --depth=1"));
}

#[test]
fn a_shell_without_hyprland_is_skipped() {
    let d = distro("arch", false);
    let st = state(&d, &[], &[], Some("sddm"));
    let plan = build(&selection(&["gnome"], Some("caelestia"), None), &d, &st);

    assert!(!keys(&plan).contains(&"shell-caelestia"));
    assert!(has_note(&plan, "skipped because Hyprland is not ticked"));
}

#[test]
fn default_login_writes_an_sddm_dropin() {
    let d = distro("arch", false);
    let st = state(&d, &[], &[], Some("sddm"));
    let plan = build(&selection(&["kde"], None, Some("kde")), &d, &st);

    let login = plan.steps.iter().find(|s| s.kind == "login").unwrap();
    assert_eq!(login.key, "login-kde");
    let script = &login.commands[0].display;
    assert!(script.contains("/etc/sddm.conf.d/99-desktops-session.conf"));
    // The drop-in is written with printf, so the session id is an argument.
    assert!(script.contains("Session=%s"));
    assert!(script.contains("'plasma'"));
}

#[test]
fn default_login_targets_accounts_service_under_gdm() {
    let d = distro("fedora", false);
    let st = state(&d, &[], &[], Some("gdm"));
    let plan = build(&selection(&["gnome"], None, Some("gnome")), &d, &st);

    let login = plan.steps.iter().find(|s| s.kind == "login").unwrap();
    assert!(login.commands[0].display.contains("AccountsService/users"));
    assert!(login.commands[0].display.contains("XSession=gnome"));
}

#[test]
fn default_login_without_a_display_manager_only_advises() {
    let d = distro("arch", false);
    let st = state(&d, &[], &[], None);
    let plan = build(&selection(&["kde"], None, Some("kde")), &d, &st);

    let login = plan.steps.iter().find(|s| s.kind == "login").unwrap();
    assert!(login.commands.is_empty());
    assert!(login.notes.iter().any(|n| n.contains("manually")));
}

#[test]
fn default_login_must_be_ticked_or_running() {
    let d = distro("arch", false);
    let st = state(&d, &[], &[], Some("sddm"));
    let plan = build(&selection(&["gnome"], None, Some("kde")), &d, &st);

    assert!(!keys(&plan).iter().any(|k| k.starts_with("login-")));
}
