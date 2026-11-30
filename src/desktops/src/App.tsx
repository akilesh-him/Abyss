import { useCallback, useEffect, useMemo, useState } from "react";
import Apply from "./components/Apply";
import Card from "./components/Card";
import Done from "./components/Done";
import Rail from "./components/Rail";
import Review from "./components/Review";
import { ArrowRightIcon, LogoMark } from "./components/icons";
import { applyPlan, buildPlan, inspect, onLog, previewMode } from "./lib/bridge";
import type { ApplyResult, Plan, Step, SystemState } from "./types";

export interface LogEntry {
  kind: string;
  text: string;
}

export default function App() {
  const [state, setState] = useState<SystemState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [defaultLogin, setDefaultLogin] = useState<string | null>(null);
  const [shell, setShell] = useState("fiordland");
  const [dryRun, setDryRun] = useState(true);
  const [step, setStep] = useState<Step>("pick");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await inspect();
      setState(next);
      setSelected(new Set(next.items.filter((i) => i.installed).map((i) => i.id)));
      setDefaultLogin(null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return onLog((kind, text) => setLogs((current) => [...current, { kind, text }]));
  }, []);

  // A plan is a snapshot of the selection, so invalidate it whenever the
  // selection changes. Building one with stale choices would be misleading.
  useEffect(() => {
    setPlan(null);
  }, [selected, defaultLogin, shell]);

  const itemsById = useMemo(() => {
    const map = new Map<string, NonNullable<SystemState>["items"][number]>();
    state?.items.forEach((item) => map.set(item.id, item));
    return map;
  }, [state]);

  const toggle = (id: string) => {
    const item = itemsById.get(id);
    if (!item || !item.available) return;
    const next = new Set(selected);
    if (next.has(id)) {
      if (item.inUse) return;
      next.delete(id);
      setSelected(next);
      if (defaultLogin === id) {
        const fallback =
          [...next].find((candidate) => itemsById.get(candidate)?.installed) ??
          state?.items.find((candidate) => candidate.inUse)?.id ??
          null;
        setDefaultLogin(fallback);
      }
    } else {
      next.add(id);
      setSelected(next);
    }
  };

  const beginReview = async () => {
    if (!state || planLoading) return;
    setPlanLoading(true);
    try {
      const next = await buildPlan({
        selected: [...selected],
        defaultLogin,
        shell,
      });
      setPlan(next);
      setStep("review");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPlanLoading(false);
    }
  };

  const startApply = async () => {
    if (!plan || running) return;
    setLogs([]);
    setResult(null);
    setStep("apply");
    setRunning(true);
    try {
      const outcome = await applyPlan(plan, dryRun);
      setResult(outcome);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setLogs((current) => [...current, { kind: "fail", text: message }]);
      setResult({ ok: false, ran: 0, failed: message });
    } finally {
      setRunning(false);
    }
  };

  const backToPick = async () => {
    setStep("pick");
    setPlan(null);
    setResult(null);
    setLogs([]);
    await load();
  };

  const reached = {
    pick: true,
    review: plan !== null,
    apply: logs.length > 0 || result !== null,
    done: result !== null,
  };

  const go = (target: Step) => {
    if (target === "review" && !plan) {
      void beginReview();
      return;
    }
    if (reached[target]) setStep(target);
  };

  if (error) {
    return (
      <div className="grid h-screen place-items-center bg-ink p-8 text-center">
        <div className="max-w-[460px]">
          <LogoMark />
          <h1 className="mt-4 text-2xl font-semibold">Could not read this system</h1>
          <p className="mt-2 text-sm text-muted">{error}</p>
          <button className="ghost mt-5" onClick={() => void load()}>
            try again
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="grid h-screen place-items-center bg-ink">
        <div className="flex flex-col items-center gap-3">
          <LogoMark />
          <span className="text-[13px] text-muted">reading your system…</span>
        </div>
      </div>
    );
  }

  const selectedCount = selected.size;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-ink">
      <Rail current={step} reached={reached} onGo={go} />

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="rings pointer-events-none absolute inset-0" />

        <header className="relative z-10 flex items-start justify-between gap-4 px-8 pt-7">
          <div className="min-w-0">
            {step === "pick" ? (
              <>
                <h1 className="text-[44px] font-semibold leading-none tracking-[-0.02em] text-[#f0f8fb]">
                  pick a desktop
                </h1>
                <p className="mt-2 text-[14.5px] text-muted">
                  tick what you want installed. anything you untick is removed cleanly.
                </p>
              </>
            ) : (
              <span className="text-[13px] text-dim">
                desktops <span className="text-[#7f99a4]">/</span>{" "}
                <span className="text-[#d8e7ee]">{step}</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {previewMode && (
              <span
                className="rounded-full border border-[#2a4550] px-3 py-1.5 text-[11px] text-dim"
                title="Browser preview with sample data. Run `npm run tauri dev` for the real system detector."
              >
                preview
              </span>
            )}
            <button
              type="button"
              onClick={() => setDryRun((value) => !value)}
              disabled={running}
              aria-pressed={dryRun}
              className={`flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-medium transition disabled:opacity-50 ${
                dryRun
                  ? "border-mint bg-mint text-[#c9f2dd]"
                  : "border-edge bg-card text-muted hover:border-accent/50"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${dryRun ? "bg-[#8ee6b8]" : "bg-dim"}`}
              />
              dry run
            </button>
          </div>
        </header>

        <main
          className={`nice-scroll relative z-10 min-h-0 flex-1 overflow-y-auto px-8 pb-36 ${
            step === "pick" ? "pt-5" : "pt-4"
          }`}
        >
          {step === "pick" && (
            <div className="grid grid-cols-1 items-start gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {state.items.map((item) => (
                <Card
                  key={item.id}
                  item={item}
                  selected={selected.has(item.id)}
                  isDefault={defaultLogin === item.id}
                  shell={shell}
                  shells={state.shells}
                  onToggle={toggle}
                  onDefault={(id) => setDefaultLogin(id)}
                  onShell={setShell}
                />
              ))}
            </div>
          )}

          {step === "review" && plan && (
            <Review plan={plan} dryRun={dryRun} currentSession={state.currentSession} />
          )}

          {step === "apply" && (
            <div className="h-full">
              <Apply logs={logs} running={running} dryRun={dryRun} result={result} />
            </div>
          )}

          {step === "done" && (
            <Done result={result} dryRun={dryRun} plan={plan} selectedCount={selectedCount} />
          )}
        </main>

        <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 px-8 pb-5">
          <div className="pointer-events-auto rounded-full border border-edge/60 bg-[#16262d]/90 px-4 py-2 text-[12px] font-medium text-muted shadow-float backdrop-blur">
            <span className="text-[#d8e7ee]">{selectedCount}</span> selected
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {step === "pick" && (
              <button
                type="button"
                className="action"
                onClick={() => void beginReview()}
                disabled={planLoading}
              >
                <ArrowRightIcon className="h-4 w-4" />
                {planLoading ? "building plan…" : "review"}
              </button>
            )}

            {step === "review" && (
              <>
                <button type="button" className="ghost" onClick={() => setStep("pick")}>
                  back
                </button>
                <button
                  type="button"
                  className="action"
                  onClick={() => void startApply()}
                  disabled={!plan || plan.steps.length === 0}
                >
                  <ArrowRightIcon className="h-4 w-4" />
                  {dryRun ? "dry run" : "apply"}
                </button>
              </>
            )}

            {step === "apply" && (
              <button
                type="button"
                className="action"
                onClick={() => setStep("done")}
                disabled={running || !result}
              >
                <ArrowRightIcon className="h-4 w-4" />
                done
              </button>
            )}

            {step === "done" && (
              <button type="button" className="action" onClick={() => void backToPick()}>
                <ArrowRightIcon className="h-4 w-4" />
                pick another
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
