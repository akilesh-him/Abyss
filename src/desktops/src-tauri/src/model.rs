use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Cmd {
    /// Human readable command, shown in the review step and the log.
    pub display: String,
    pub program: String,
    pub args: Vec<String>,
    pub elevated: bool,
}

fn quote(value: &str) -> String {
    if value.is_empty() {
        return "''".into();
    }
    let safe = value
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "-_./:=@,+".contains(c));
    if safe {
        value.to_string()
    } else {
        format!("'{}'", value.replace('\'', "'\\''"))
    }
}

impl Cmd {
    pub fn new(program: &str, args: &[&str], elevated: bool) -> Self {
        let display = args.iter().map(|a| quote(a)).collect::<Vec<_>>().join(" ");
        Self {
            display: if display.is_empty() {
                program.to_string()
            } else {
                format!("{program} {display}")
            },
            program: program.to_string(),
            args: args.iter().map(|a| a.to_string()).collect(),
            elevated,
        }
    }

    pub fn with_args(program: &str, args: Vec<String>, elevated: bool) -> Self {
        let refs: Vec<&str> = args.iter().map(|a| a.as_str()).collect();
        let display = refs.iter().map(|a| quote(a)).collect::<Vec<_>>().join(" ");
        Self {
            display: if display.is_empty() {
                program.to_string()
            } else {
                format!("{program} {display}")
            },
            program: program.to_string(),
            args,
            elevated,
        }
    }

    /// A multi-line script executed with bash. `display` keeps the script
    /// readable in the review step instead of hiding it behind `bash -lc`.
    pub fn script(script: &str, elevated: bool) -> Self {
        Self {
            display: script.trim().to_string(),
            program: "bash".into(),
            args: vec!["-lc".into(), script.to_string()],
            elevated,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Distro {
    pub id: String,
    pub id_like: String,
    pub name: String,
    pub family: String,
    pub package_manager: String,
    pub aur_helper: Option<String>,
    pub is_ubuntu: bool,
    pub is_linux: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ItemState {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub description: String,
    pub available: bool,
    pub installed: bool,
    pub in_use: bool,
    pub packages: Vec<String>,
    pub source: String,
    pub note: Option<String>,
    pub session_id: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ShellState {
    pub id: String,
    pub name: String,
    pub repo: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SystemState {
    pub distro: Distro,
    pub items: Vec<ItemState>,
    pub shells: Vec<ShellState>,
    pub current_session: String,
    pub display_manager: Option<String>,
    pub session_list: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    pub selected: Vec<String>,
    pub default_login: Option<String>,
    pub shell: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PlanStep {
    pub key: String,
    pub title: String,
    pub detail: String,
    pub kind: String,
    pub commands: Vec<Cmd>,
    pub notes: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub distro: Distro,
    pub steps: Vec<PlanStep>,
    pub notes: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub kind: String,
    pub text: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ApplyResult {
    pub ok: bool,
    pub ran: usize,
    pub failed: Option<String>,
}
