use crate::model::{ApplyResult, Cmd, LogLine, Plan};
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::thread;
use tauri::{AppHandle, Emitter};

fn emit(app: &AppHandle, kind: &str, text: impl Into<String>) {
    let _ = app.emit(
        "desktop-log",
        LogLine {
            kind: kind.into(),
            text: text.into(),
        },
    );
}

fn command_for(cmd: &Cmd) -> Command {
    let mut command = if cmd.elevated {
        let mut c = Command::new("pkexec");
        c.arg(&cmd.program);
        c.args(&cmd.args);
        c
    } else {
        let mut c = Command::new(&cmd.program);
        c.args(&cmd.args);
        c
    };
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("DEBIAN_FRONTEND", "noninteractive")
        .env("GIT_TERMINAL_PROMPT", "0");
    command
}

fn run_one(app: &AppHandle, cmd: &Cmd) -> Result<i32, String> {
    let mut child = command_for(cmd)
        .spawn()
        .map_err(|e| format!("could not start `{}`: {e}", cmd.program))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let out_handle = app.clone();
    let out_thread = stdout.map(|pipe| {
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                emit(&out_handle, "out", line);
            }
        })
    });

    let err_handle = app.clone();
    let err_thread = stderr.map(|pipe| {
        thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                emit(&err_handle, "err", line);
            }
        })
    });

    let status = child.wait().map_err(|e| e.to_string())?;
    if let Some(t) = out_thread {
        let _ = t.join();
    }
    if let Some(t) = err_thread {
        let _ = t.join();
    }
    Ok(status.code().unwrap_or(-1))
}

pub fn apply(app: &AppHandle, plan: &Plan, dry_run: bool) -> ApplyResult {
    let total: usize = plan.steps.iter().map(|s| s.commands.len()).sum();
    let mode = if dry_run { "dry run" } else { "apply" };
    emit(
        app,
        "sys",
        format!("{} · {} · {total} command(s)", plan.distro.name, mode),
    );

    let mut ran = 0usize;

    for step in &plan.steps {
        emit(app, "step", &step.title);
        if step.commands.is_empty() {
            for note in &step.notes {
                emit(app, "note", note);
            }
            continue;
        }
        for cmd in &step.commands {
            for line in cmd.display.lines() {
                if dry_run {
                    emit(app, "dry", format!("$ {line}"));
                } else {
                    emit(app, "cmd", format!("$ {line}"));
                }
            }
            if dry_run {
                ran += 1;
                continue;
            }
            match run_one(app, cmd) {
                Ok(0) => {
                    ran += 1;
                    emit(app, "ok", "");
                }
                Ok(code) => {
                    ran += 1;
                    let message = format!("{} exited with status {code}", cmd.program);
                    emit(app, "fail", &message);
                    return ApplyResult {
                        ok: false,
                        ran,
                        failed: Some(message),
                    };
                }
                Err(error) => {
                    emit(app, "fail", &error);
                    return ApplyResult {
                        ok: false,
                        ran,
                        failed: Some(error),
                    };
                }
            }
        }
        for note in &step.notes {
            emit(app, "note", note);
        }
    }

    emit(
        app,
        "done",
        if dry_run {
            "Dry run complete. Nothing was changed."
        } else {
            "All commands finished."
        },
    );

    ApplyResult {
        ok: true,
        ran,
        failed: None,
    }
}
