import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ApplyResult, LogLine, Plan, Selection, SystemState } from "../types";
import { demoApply, demoPlan, demoState, type Listener } from "./demo";

export const previewMode =
  typeof window === "undefined" || !("__TAURI_INTERNALS__" in window);

export async function inspect(): Promise<SystemState> {
  if (previewMode) {
    await new Promise((resolve) => setTimeout(resolve, 180));
    return demoState();
  }
  return invoke<SystemState>("inspect");
}

export async function buildPlan(selection: Selection): Promise<Plan> {
  if (previewMode) {
    await new Promise((resolve) => setTimeout(resolve, 220));
    return demoPlan(selection);
  }
  return invoke<Plan>("build_plan", { selection });
}

export async function applyPlan(plan: Plan, dryRun: boolean): Promise<ApplyResult> {
  if (previewMode) {
    return demoApply(plan, dryRun, dispatch);
  }
  return invoke<ApplyResult>("apply", { plan, dryRun });
}

const listeners = new Set<Listener>();

function dispatch(kind: string, text: string) {
  listeners.forEach((listener) => listener(kind as Parameters<Listener>[0], text));
}

export function onLog(listener: Listener): () => void {
  if (previewMode) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
  let cancelled = false;
  let unlisten: UnlistenFn | undefined;
  listen<LogLine>("desktop-log", (event) => {
    listener(event.payload.kind as Parameters<Listener>[0], event.payload.text);
  }).then((fn) => {
    // React StrictMode unmounts the first effect before listen() resolves.
    if (cancelled) fn();
    else unlisten = fn;
  });
  return () => {
    cancelled = true;
    unlisten?.();
  };
}
