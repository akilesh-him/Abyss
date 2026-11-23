import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, PanelLeft, PanelLeftClose, RotateCw, Search } from 'lucide-react'
import type { Essential, Workspace } from '../types'
import { IconButton } from './IconButton'
import { Essentials } from './Essentials'
import { TabList } from './TabList'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'
import { CustomAddons } from './CustomAddons'
import type { SidebarAddon, SidebarAddonContext } from './CustomAddons'

function AddressBar({ value, onSubmit }: { value: string; onSubmit: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [editing, setEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  return (
    <form
      className="relative mt-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(draft)
        inputRef.current?.blur()
      }}
    >
      <Search
        size={12}
        strokeWidth={2}
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/30"
      />
      <input
        ref={inputRef}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setDraft(value)
            inputRef.current?.blur()
          }
        }}
        placeholder="Search or enter address"
        spellCheck={false}
        aria-label="Address and search bar"
        className="h-7 w-full rounded-full border border-white/[0.07] bg-white/[0.055] pl-7 pr-2.5 text-[11.5px] text-white/80 outline-none transition-colors placeholder:text-white/30 focus:border-white/15 focus:bg-white/[0.08]"
      />
    </form>
  )
}

type SidebarProps = {
  workspace: Workspace
  workspaces: Workspace[]
  essentials: Essential[]
  addons: SidebarAddon[]
  addonContext: SidebarAddonContext
  expanded: boolean
  onToggle: () => void
  onSelectWorkspace: (workspaceId: string) => void
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onNewTab: () => void
  onNavigate: (input: string) => void
  onOpenEssential: (url: string) => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onOpenSettings: () => void
}

export function Sidebar({
  workspace,
  workspaces,
  essentials,
  addons,
  addonContext,
  expanded,
  onToggle,
  onSelectWorkspace,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onNavigate,
  onOpenEssential,
  onBack,
  onForward,
  onReload,
  onOpenSettings,
}: SidebarProps) {
  const activeTab = workspace.tabs.find((tab) => tab.id === workspace.activeTabId) ?? null
  const ToggleIcon = expanded ? PanelLeftClose : PanelLeft

  return (
    <aside className="zen-panel flex h-full w-[250px] min-w-[250px] flex-col overflow-hidden">
      <div className="px-1.5 pt-1.5">
        <div className="flex items-center gap-0.5">
          <IconButton icon={ToggleIcon} label="Toggle sidebar (Ctrl+B)" onClick={onToggle} />
          <span className="mx-1 h-4 w-px bg-white/10" aria-hidden />
          <IconButton icon={ArrowLeft} label="Back" onClick={onBack} />
          <IconButton icon={ArrowRight} label="Forward" onClick={onForward} />
          <IconButton icon={RotateCw} label="Reload tab" onClick={onReload} />
        </div>
        <AddressBar value={activeTab?.url ?? ''} onSubmit={onNavigate} />
      </div>

      <div className="zen-scroll flex-1 overflow-y-auto overflow-x-hidden px-1.5 pb-2 pt-3">
        <Essentials essentials={essentials} onOpen={onOpenEssential} />

        <div className="mt-3 flex items-center justify-between px-2 pb-1.5">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">{workspace.name}</h2>
          <span className="text-[10px] tabular-nums text-white/25">{workspace.tabs.length}</span>
        </div>

        <TabList
          tabs={workspace.tabs}
          activeTabId={workspace.activeTabId}
          onSelectTab={onSelectTab}
          onCloseTab={onCloseTab}
          onNewTab={onNewTab}
        />

        <CustomAddons addons={addons} context={addonContext} />
      </div>

      <WorkspaceSwitcher
        workspaces={workspaces}
        activeWorkspaceId={workspace.id}
        onSelectWorkspace={onSelectWorkspace}
        onOpenSettings={onOpenSettings}
      />
    </aside>
  )
}
