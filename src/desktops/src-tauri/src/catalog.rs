pub struct ItemDef {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: &'static str,
    pub description: &'static str,
    /// Binaries that prove the item is installed.
    pub binaries: &'static [&'static str],
    /// Case-insensitive keywords matched against session names and
    /// XDG_CURRENT_DESKTOP to work out what is installed and running.
    pub sessions: &'static [&'static str],
    /// Default .desktop session identifier used by the display manager.
    pub login_session: &'static str,
}

pub static ITEMS: &[ItemDef] = &[
    ItemDef {
        id: "kde",
        name: "KDE Plasma",
        kind: "desktop",
        description: "Modern, flexible and familiar. Works like Windows out of the box.",
        binaries: &["plasmashell"],
        sessions: &["kde", "plasma"],
        login_session: "plasma",
    },
    ItemDef {
        id: "gnome",
        name: "GNOME",
        kind: "desktop",
        description: "Clean and focused, with a workflow built around activities.",
        binaries: &["gnome-shell"],
        sessions: &["gnome", "ubuntu"],
        login_session: "gnome",
    },
    ItemDef {
        id: "cosmic",
        name: "COSMIC",
        kind: "desktop",
        description: "System76's new desktop, written in Rust, with optional tiling.",
        binaries: &["cosmic-session", "cosmic-comp"],
        sessions: &["cosmic"],
        login_session: "cosmic",
    },
    ItemDef {
        id: "xfce",
        name: "Xfce",
        kind: "desktop",
        description: "Light and traditional. Good on older hardware.",
        binaries: &["xfce4-session"],
        sessions: &["xfce"],
        login_session: "xfce",
    },
    ItemDef {
        id: "cinnamon",
        name: "Cinnamon",
        kind: "desktop",
        description: "Linux Mint's desktop. A taskbar, a menu, no surprises.",
        binaries: &["cinnamon"],
        sessions: &["cinnamon", "x-cinnamon"],
        login_session: "cinnamon",
    },
    ItemDef {
        id: "budgie",
        name: "Budgie",
        kind: "desktop",
        description: "Simple and elegant, with a side panel for notifications.",
        binaries: &["budgie-desktop", "budgie-wm"],
        sessions: &["budgie"],
        login_session: "budgie-desktop",
    },
    ItemDef {
        id: "mate",
        name: "MATE",
        kind: "desktop",
        description: "The classic GNOME 2 layout, still maintained.",
        binaries: &["mate-session"],
        sessions: &["mate"],
        login_session: "mate",
    },
    ItemDef {
        id: "lxqt",
        name: "LXQt",
        kind: "desktop",
        description: "Lightweight Qt desktop.",
        binaries: &["lxqt-session"],
        sessions: &["lxqt"],
        login_session: "lxqt",
    },
    ItemDef {
        id: "deepin",
        name: "Deepin",
        kind: "desktop",
        description: "Polished desktop from the deepin project.",
        binaries: &["startdde", "dde-desktop"],
        sessions: &["deepin", "dde"],
        login_session: "deepin",
    },
    ItemDef {
        id: "enlightenment",
        name: "Enlightenment",
        kind: "desktop",
        description: "Fast and unusual, with lots of eye candy.",
        binaries: &["enlightenment"],
        sessions: &["enlightenment"],
        login_session: "enlightenment",
    },
    ItemDef {
        id: "lxde",
        name: "LXDE",
        kind: "desktop",
        description: "Very light GTK desktop.",
        binaries: &["startlxde", "lxsession"],
        sessions: &["lxde"],
        login_session: "LXDE",
    },
    ItemDef {
        id: "hyprland",
        name: "Hyprland",
        kind: "wm",
        description: "Animated tiling compositor. The home of most riced setups.",
        binaries: &["Hyprland", "hyprland"],
        sessions: &["hyprland"],
        login_session: "hyprland",
    },
    ItemDef {
        id: "niri",
        name: "niri",
        kind: "wm",
        description: "Scrollable tiling. Windows sit on an endless strip.",
        binaries: &["niri"],
        sessions: &["niri"],
        login_session: "niri",
    },
    ItemDef {
        id: "sway",
        name: "Sway",
        kind: "wm",
        description: "i3 for Wayland. Stable and keyboard driven.",
        binaries: &["sway"],
        sessions: &["sway"],
        login_session: "sway",
    },
    ItemDef {
        id: "labwc",
        name: "labwc",
        kind: "wm",
        description: "Openbox-style stacking compositor for Wayland.",
        binaries: &["labwc"],
        sessions: &["labwc"],
        login_session: "labwc",
    },
    ItemDef {
        id: "i3",
        name: "i3",
        kind: "wm",
        description: "The classic manual tiling window manager for X11.",
        binaries: &["i3"],
        sessions: &["i3"],
        login_session: "i3",
    },
    ItemDef {
        id: "bspwm",
        name: "bspwm",
        kind: "wm",
        description: "Binary space partitioning, configured with shell scripts.",
        binaries: &["bspwm"],
        sessions: &["bspwm"],
        login_session: "bspwm",
    },
    ItemDef {
        id: "awesome",
        name: "awesome",
        kind: "wm",
        description: "Tiling and floating, configured in Lua.",
        binaries: &["awesome"],
        sessions: &["awesome"],
        login_session: "awesome",
    },
    ItemDef {
        id: "qtile",
        name: "Qtile",
        kind: "wm",
        description: "Tiling window manager written and configured in Python.",
        binaries: &["qtile"],
        sessions: &["qtile"],
        login_session: "qtile",
    },
    ItemDef {
        id: "xmonad",
        name: "xmonad",
        kind: "wm",
        description: "Tiling window manager configured in Haskell.",
        binaries: &["xmonad"],
        sessions: &["xmonad"],
        login_session: "xmonad",
    },
];

pub struct ShellDef {
    pub id: &'static str,
    pub name: &'static str,
    pub repo: &'static str,
}

pub static SHELLS: &[ShellDef] = &[
    ShellDef {
        id: "fiordland",
        name: "Fiordland Shell",
        repo: "https://github.com/fiordland-shell/fiordland",
    },
    ShellDef {
        id: "noctalia",
        name: "Noctalia",
        repo: "https://github.com/noctalia-dev/noctalia-shell",
    },
    ShellDef {
        id: "dux",
        name: "Dux Shell",
        repo: "https://github.com/dux-shell/dux",
    },
    ShellDef {
        id: "caelestia",
        name: "Caelestia",
        repo: "https://github.com/caelestia-dots/shell",
    },
    ShellDef {
        id: "illogical-impulse",
        name: "Illogical-Impulse",
        repo: "https://github.com/end-4/dots-hyprland",
    },
    ShellDef {
        id: "hyde",
        name: "HyDE",
        repo: "https://github.com/HyDE-Project/HyDE",
    },
    ShellDef {
        id: "ml4w",
        name: "ML4W",
        repo: "https://github.com/mylinuxforwork/dotfiles",
    },
    ShellDef {
        id: "jakoolit",
        name: "JaKooLit",
        repo: "https://github.com/JaKooLit/Hyprland-Dots",
    },
];

pub fn item(id: &str) -> Option<&'static ItemDef> {
    ITEMS.iter().find(|i| i.id == id)
}

pub fn shell(id: &str) -> Option<&'static ShellDef> {
    SHELLS.iter().find(|s| s.id == id)
}
