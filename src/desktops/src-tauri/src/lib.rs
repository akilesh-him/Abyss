mod catalog;
mod distro;
mod model;
mod plan;
mod runner;
mod system;

use model::{ApplyResult, Plan, Selection, SystemState};
use tauri::AppHandle;

#[tauri::command]
fn inspect() -> SystemState {
    system::inspect()
}

#[tauri::command]
fn build_plan(selection: Selection) -> Plan {
    let distro = distro::detect();
    let state = system::inspect();
    plan::build(&selection, &distro, &state)
}

#[tauri::command]
async fn apply(app: AppHandle, plan: Plan, dry_run: bool) -> Result<ApplyResult, String> {
    tauri::async_runtime::spawn_blocking(move || runner::apply(&app, &plan, dry_run))
        .await
        .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![inspect, build_plan, apply])
        .run(tauri::generate_context!())
        .expect("error while running Desktops");
}
