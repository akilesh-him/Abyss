import type { ItemState, ShellState } from "../types";
import { CheckIcon, ChevronRightIcon, StarIcon } from "./icons";

interface Props {
  item: ItemState;
  selected: boolean;
  isDefault: boolean;
  shell: string;
  shells: ShellState[];
  onToggle: (id: string) => void;
  onDefault: (id: string) => void;
  onShell: (id: string) => void;
}

export default function Card({
  item,
  selected,
  isDefault,
  shell,
  shells,
  onToggle,
  onDefault,
  onShell,
}: Props) {
  const locked = item.inUse;
  const showShell = item.id === "hyprland" && selected;
  const status = item.inUse ? "in use" : item.installed ? "installed" : null;

  return (
    <div
      role="checkbox"
      aria-checked={selected}
      aria-disabled={!item.available}
      tabIndex={0}
      onClick={() => {
        if (item.available) onToggle(item.id);
      }}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && item.available) {
          event.preventDefault();
          onToggle(item.id);
        }
      }}
      className={[
        "card-shell rise cursor-pointer select-none",
        selected ? "selected" : "",
        locked ? "locked" : "",
        !item.available ? "opacity-55" : "",
      ].join(" ")}
      title={locked ? "This is your live session and cannot be removed." : undefined}
    >
      <div className="flex items-start gap-3">
        <span className="chip">
          {selected ? (
            <CheckIcon className="h-[17px] w-[17px]" />
          ) : (
            <ChevronRightIcon className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-[17px] font-semibold leading-tight text-[#eef6fa]">
            {item.name}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <p className="text-[11px] text-dim">
              {item.kind === "wm" ? "window manager" : "desktop"}
            </p>
            {status && (
              <span className={`status ${item.inUse ? "in-use" : "installed"}`}>{status}</span>
            )}
          </div>
        </div>
      </div>

      <p className="mt-3 text-[13px] leading-[1.4] text-muted">{item.description}</p>

      {item.note && (
        <p className="mt-2 text-[11px] leading-snug text-[#7f969f]">{item.note}</p>
      )}

      {showShell && (
        <div className="fade mt-3 border-t border-white/[0.06] pt-3" onClick={(event) => event.stopPropagation()}>
          <div className="mb-1.5">
            <span className="text-[11px] font-medium text-muted">shell</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[...shells, { id: "none", name: "None" }].map((preset) => {
              const active = shell === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onShell(preset.id)}
                  className={`pill ${active ? "on" : ""}`}
                  aria-pressed={active}
                >
                  {active && <CheckIcon className="h-3 w-3" />}
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selected && (
        <div className="fade mt-3 border-t border-white/[0.06] pt-3" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            onClick={() => onDefault(item.id)}
            aria-pressed={isDefault}
            className={`pill ${isDefault ? "on" : ""}`}
          >
            <StarIcon className="h-3 w-3" />
            default login
          </button>
        </div>
      )}
    </div>
  );
}
