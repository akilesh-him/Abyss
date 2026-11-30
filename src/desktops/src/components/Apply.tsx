import { useEffect, useRef } from "react";
import type { ApplyResult } from "../types";
import type { LogEntry } from "../App";

const styles: Record<string, string> = {
  sys: "text-[#7f969f]",
  step: "mt-3 font-semibold text-[#f0cf8e]",
  cmd: "text-[#8fd0ff]",
  dry: "text-[#7fd6b0]",
  out: "text-[#b9d7e3]",
  err: "text-[#ff9b9b]",
  fail: "text-[#ff9b9b] font-semibold",
  note: "text-[#6f8894] italic",
  done: "mt-2 font-semibold text-[#8ee6b8]",
};

interface Props {
  logs: LogEntry[];
  running: boolean;
  dryRun: boolean;
  result: ApplyResult | null;
}

export default function Apply({ logs, running, dryRun, result }: Props) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [logs.length]);

  return (
    <div className="mx-auto flex h-full w-full max-w-[1180px] flex-col pb-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[40px] font-semibold leading-none tracking-tight text-[#eff7fb]">
            {running ? (dryRun ? "dry running" : "applying") : "finished"}
          </h1>
          <p className="mt-2 text-[14px] text-muted">
            {dryRun
              ? "every command is printed below. your system is untouched."
              : "commands run one at a time. keep this window open until it finishes."}
          </p>
        </div>
        <span className="flex items-center gap-2 rounded-full border border-[#223a45] bg-[#172a32] px-3 py-1.5 text-[12px] text-muted">
          {running && <span className="spinner h-3 w-3 rounded-full border-2 border-accent border-t-transparent" />}
          {running ? "working" : result?.ok ? "finished" : "stopped"}
        </span>
      </div>

      <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#223a45] bg-[#0c1a20] shadow-float">
        <div className="flex items-center gap-2 border-b border-[#1c313a] px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#35505c]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#35505c]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#35505c]" />
          <span className="ml-2 font-mono text-[11px] text-dim">
            {dryRun ? "dry run" : "pkexec · privileged"}
          </span>
        </div>
        <div className="nice-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {logs.map((line, index) => (
            <div key={index} className={`log-line ${styles[line.kind] ?? "text-[#b9d7e3]"}`}>
              {line.text || "\u00a0"}
            </div>
          ))}
          {logs.length === 0 && (
            <div className="log-line text-dim">waiting for the first command…</div>
          )}
          <div ref={end} />
        </div>
      </div>
    </div>
  );
}
