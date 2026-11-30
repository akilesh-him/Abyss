import type { Plan, PlanStep } from "../types";

const kindLabel: Record<string, string> = {
  repo: "repository",
  install: "install",
  remove: "remove",
  shell: "shell",
  login: "login",
};

const kindClass: Record<string, string> = {
  repo: "bg-[#3a2f1c] text-[#f0cf8e]",
  install: "bg-[#1c3242] text-[#9ed3f5]",
  remove: "bg-[#3a2327] text-[#f3a6ae]",
  shell: "bg-[#2b2340] text-[#c9b6f5]",
  login: "bg-mint text-[#b7ecd4]",
};

function StepBlock({ step, index }: { step: PlanStep; index: number }) {
  return (
    <div className="rounded-2xl border border-[#223a45] bg-[#172a32] p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#203741] text-[11px] font-semibold text-muted">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold text-[#eaf4f8]">{step.title}</h3>
            <span className={`status normal-case tracking-normal ${kindClass[step.kind] ?? ""}`}>
              {kindLabel[step.kind] ?? step.kind}
            </span>
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{step.detail}</p>
          {step.commands.map((command, commandIndex) => (
            <pre key={commandIndex} className="code-block mt-2.5">
              <span className="select-none text-dim">$ </span>
              {command.display}
              {command.elevated && (
                <span className="ml-2 select-none text-[10px] uppercase tracking-wide text-[#6f8894]">
                  elevated
                </span>
              )}
            </pre>
          ))}
          {step.notes.map((note, noteIndex) => (
            <p key={noteIndex} className="mt-2 text-[11.5px] leading-snug text-[#7f969f]">
              {note}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

interface Props {
  plan: Plan;
  dryRun: boolean;
  currentSession: string;
}

export default function Review({ plan, dryRun, currentSession }: Props) {
  const d = plan.distro;
  const meta = [
    ["distro", d.name],
    ["packages", d.packageManager],
    ["aur helper", d.aurHelper ?? "none"],
  ];

  return (
    <div className="mx-auto w-full max-w-[1180px] pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[40px] font-semibold leading-none tracking-tight text-[#eff7fb]">
            review
          </h1>
          <p className="mt-2 text-[14px] text-muted">
            this is exactly what runs on your machine. nothing is hidden.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1.5 text-[12px] font-medium ${
            dryRun
              ? "border-mint bg-mint/60 text-[#b7ecd4]"
              : "border-[#5a3036] bg-[#3a2327] text-[#f3a6ae]"
          }`}
        >
          {dryRun ? "dry run · commands are printed, not executed" : "live run · this changes your system"}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {meta.map(([label, value]) => (
          <span
            key={label}
            className="rounded-lg border border-[#223a45] bg-[#172a32] px-3 py-1.5 text-[12px] text-muted"
          >
            <span className="mr-1.5 text-[10px] uppercase tracking-wide text-dim">{label}</span>
            <span className="text-[#d8e7ee]">{value}</span>
          </span>
        ))}
        <span className="rounded-lg border border-[#223a45] bg-[#172a32] px-3 py-1.5 text-[12px] text-muted">
          <span className="mr-1.5 text-[10px] uppercase tracking-wide text-dim">live session</span>
          <span className="text-[#d8e7ee]">{currentSession}</span>
        </span>
      </div>

      {plan.steps.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-[#2a4550] bg-[#172a32]/60 p-8 text-center text-[13px] text-muted">
          Nothing to change yet. Go back and tick a desktop, or untick an installed one.
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {plan.steps.map((step, index) => (
            <StepBlock key={step.key} step={step} index={index} />
          ))}
        </div>
      )}

      <div className="mt-5 space-y-1.5">
        {plan.notes.map((note, index) => (
          <p key={index} className="text-[12px] leading-relaxed text-[#7f969f]">
            · {note}
          </p>
        ))}
      </div>
    </div>
  );
}
