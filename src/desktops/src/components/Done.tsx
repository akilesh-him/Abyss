import type { ApplyResult, Plan } from "../types";

interface Props {
  result: ApplyResult | null;
  dryRun: boolean;
  plan: Plan | null;
  selectedCount: number;
}

export default function Done({ result, dryRun, plan, selectedCount }: Props) {
  const ok = result?.ok ?? false;
  const installs = plan?.steps.filter((s) => s.kind === "install").length ?? 0;
  const removals = plan?.steps.filter((s) => s.kind === "remove").length ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col items-center pb-10 pt-10 text-center">
      <div
        className={`grid h-16 w-16 place-items-center rounded-full ${
          ok ? "bg-mint text-[#a9e7c9]" : "bg-[#3a2327] text-[#f3a6ae]"
        }`}
      >
        {ok ? (
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.2 4.2L19 6.8" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        )}
      </div>

      <h1 className="mt-5 text-[40px] font-semibold leading-none tracking-tight text-[#eff7fb]">
        {ok ? (dryRun ? "dry run complete" : "all done") : "stopped early"}
      </h1>
      <p className="mt-3 max-w-[520px] text-[14px] leading-relaxed text-muted">
        {ok
          ? dryRun
            ? "Nothing was changed. Turn dry run off in the top right when you are ready to touch the system."
            : "Your selected desktops are installed and anything you unticked has been removed. Log out to pick the new session."
          : result?.failed ?? "A command failed. Nothing after it was run."}
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <span className="rounded-lg border border-[#223a45] bg-[#172a32] px-3 py-2 text-[12px] text-muted">
          <span className="mr-1.5 text-dim">selected</span>
          <span className="text-[#d8e7ee]">{selectedCount}</span>
        </span>
        <span className="rounded-lg border border-[#223a45] bg-[#172a32] px-3 py-2 text-[12px] text-muted">
          <span className="mr-1.5 text-dim">commands</span>
          <span className="text-[#d8e7ee]">{result?.ran ?? 0}</span>
        </span>
        <span className="rounded-lg border border-[#223a45] bg-[#172a32] px-3 py-2 text-[12px] text-muted">
          <span className="mr-1.5 text-dim">installs</span>
          <span className="text-[#d8e7ee]">{installs}</span>
        </span>
        <span className="rounded-lg border border-[#223a45] bg-[#172a32] px-3 py-2 text-[12px] text-muted">
          <span className="mr-1.5 text-dim">removals</span>
          <span className="text-[#d8e7ee]">{removals}</span>
        </span>
      </div>

      {ok && !dryRun && plan?.distro && (
        <p className="mt-6 max-w-[520px] rounded-xl border border-[#223a45] bg-[#172a32] px-4 py-3 text-[12.5px] leading-relaxed text-[#8fa8b3]">
          Your live session was never touched. After logging out, choose the new desktop at the
          login screen. To undo later, run this app again and untick what you no longer need.
        </p>
      )}
    </div>
  );
}
