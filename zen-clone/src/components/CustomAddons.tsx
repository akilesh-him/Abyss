import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { Tab, Workspace } from '../types'

/** Everything a custom widget needs to act on the browser. */
export type SidebarAddonContext = {
  workspace: Workspace
  activeTab: Tab | null
  /** Navigate the active tab. Accepts a URL or a search query. */
  navigate: (input: string) => void
  /** Open a URL in a new tab of the active workspace. */
  openTab: (url: string) => void
  /** Hard-reload the active tab. */
  reload: () => void
}

export type SidebarAddon = {
  id: string
  title: string
  icon?: LucideIcon
  /** Rendered inside the add-on card. Falls back to `children` of <CustomAddons />. */
  render?: (context: SidebarAddonContext) => ReactNode
}

type CustomAddonsProps = {
  addons?: SidebarAddon[]
  context: SidebarAddonContext
  children?: ReactNode
}

/**
 * Extensible slot at the bottom of the sidebar.
 *
 * Add tools without touching the rest of the shell:
 *
 *   const addons: SidebarAddon[] = [
 *     {
 *       id: 'clock',
 *       title: 'Clock',
 *       render: () => <span>{new Date().toLocaleTimeString()}</span>,
 *     },
 *     {
 *       id: 'shortcut',
 *       title: 'Docs',
 *       render: (ctx) => (
 *         <button onClick={() => ctx.openTab('https://developer.mozilla.org')}>Open MDN</button>
 *       ),
 *     },
 *   ]
 *
 *   <CustomAddons addons={addons} context={context} />
 */
export function CustomAddons({ addons = [], context, children }: CustomAddonsProps) {
  return (
    <section aria-label="Custom add-ons" className="mt-3">
      <h2 className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">Add-ons</h2>

      {addons.length === 0 && !children ? (
        <div className="rounded-[10px] border border-dashed border-white/[0.1] px-2.5 py-3 text-[11px] leading-relaxed text-white/30">
          Custom widgets go here — pass <code className="text-white/50">addons</code> to{' '}
          <code className="text-white/50">&lt;CustomAddons /&gt;</code>.
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {addons.map((addon) => {
            const Icon = addon.icon
            return (
              <div key={addon.id} className="rounded-[10px] border border-white/[0.06] bg-white/[0.035] px-2.5 py-2">
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-white/35">
                  {Icon && <Icon size={11} strokeWidth={2} />}
                  {addon.title}
                </div>
                <div className="text-[12px] text-white/70">{addon.render?.(context)}</div>
              </div>
            )
          })}
          {children}
        </div>
      )}
    </section>
  )
}
