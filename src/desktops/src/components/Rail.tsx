import type { Step } from "../types";
import {
  ArrowDownIcon,
  CheckCircleIcon,
  CheckIcon,
  ListIcon,
  LogoMark,
} from "./icons";

const steps: { key: Step; label: string; icon: typeof CheckIcon }[] = [
  { key: "pick", label: "pick", icon: CheckCircleIcon },
  { key: "review", label: "review", icon: ListIcon },
  { key: "apply", label: "apply", icon: ArrowDownIcon },
  { key: "done", label: "done", icon: CheckIcon },
];

interface Props {
  current: Step;
  reached: Record<Step, boolean>;
  onGo: (step: Step) => void;
}

export default function Rail({ current, reached, onGo }: Props) {
  const order = steps.map((s) => s.key);
  return (
    <aside className="flex h-full w-[116px] shrink-0 flex-col items-center border-r border-white/[0.04] bg-[#112027]/70 px-3 py-5">
      <LogoMark />
      <nav className="mt-6 flex w-full flex-col gap-1.5">
        {steps.map(({ key, label, icon: Icon }) => {
          const active = current === key;
          const done = order.indexOf(key) < order.indexOf(current);
          const enabled = reached[key];
          return (
            <button
              key={key}
              type="button"
              disabled={!enabled}
              onClick={() => onGo(key)}
              className={
                "nav-step " +
                (active ? "active " : "") +
                (done ? "done " : "") +
                (!enabled ? "opacity-40 " : "")
              }
              title={enabled ? `Go to ${label}` : undefined}
            >
              <span className="bubble">
                <Icon className="h-[17px] w-[17px]" />
              </span>
              {label}
            </button>
          );
        })}
      </nav>
      <div className="mt-auto text-[9px] uppercase tracking-[0.2em] text-dim/70">
        v0.1
      </div>
    </aside>
  );
}
