import { Briefcase, FlaskConical, Settings, User } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Workspace, WorkspaceIcon } from '../types'

const ICONS: Record<WorkspaceIcon, LucideIcon> = {
  user: User,
  briefcase: Briefcase,
  flask: FlaskConical,
}

type WorkspaceSwitcherProps = {
  workspaces: Workspace[]
  activeWorkspaceId: string
  onSelectWorkspace: (workspaceId: string) => void
  onOpenSettings: () => void
}

/** Minimal icon bar pinned to the bottom of the sidebar. */
export function WorkspaceSwitcher({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onOpenSettings,
}: WorkspaceSwitcherProps) {
  return (
    <div className="flex items-center gap-1 border-t border-white/[0.06] px-1.5 py-1.5">
      {workspaces.map((workspace) => {
        const Icon = ICONS[workspace.icon]
        const isActive = workspace.id === activeWorkspaceId
        return (
          <button
            key={workspace.id}
            type="button"
            onClick={() => onSelectWorkspace(workspace.id)}
            aria-label={`${workspace.name} workspace`}
            aria-pressed={isActive}
            title={`${workspace.name} · ${workspace.tabs.length} tab${workspace.tabs.length === 1 ? '' : 's'}`}
            className={`relative grid h-7 w-7 place-items-center rounded-md transition-colors duration-150 ${
              isActive
                ? 'bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] text-white'
                : 'text-white/45 hover:bg-white/[0.07] hover:text-white/80'
            }`}
          >
            <Icon size={14} strokeWidth={1.75} />
            {isActive && (
              <span className="absolute -bottom-[3px] left-1/2 h-[2px] w-3 -translate-x-1/2 rounded-full bg-[var(--accent)]" />
            )}
          </button>
        )
      })}

      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Settings"
        title="Settings (themes, engine URL)"
        className="ml-auto grid h-7 w-7 place-items-center rounded-md text-white/45 transition-colors duration-150 hover:bg-white/[0.07] hover:text-white/80"
      >
        <Settings size={14} strokeWidth={1.75} />
      </button>
    </div>
  )
}
