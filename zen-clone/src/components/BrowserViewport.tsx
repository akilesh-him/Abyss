import { PanelLeft } from 'lucide-react'
import type { Tab } from '../types'

type BrowserViewportProps = {
  tabs: Tab[]
  activeTabId: string
  registerFrame: (tabId: string, element: HTMLIFrameElement | null) => void
  sidebarCollapsed: boolean
  onShowSidebar: () => void
  notice: string | null
}

/**
 * Main browser surface. Every tab's iframe stays mounted (hidden when inactive)
 * so switching tabs keeps the embedded engine's state, exactly like a real browser.
 */
export function BrowserViewport({
  tabs,
  activeTabId,
  registerFrame,
  sidebarCollapsed,
  onShowSidebar,
  notice,
}: BrowserViewportProps) {
  return (
    <main className="relative h-full min-w-0 flex-1 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0c0c0e] shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)]">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId
        return (
          <iframe
            key={`${tab.id}:${tab.reloadNonce}`}
            ref={(element) => registerFrame(tab.id, element)}
            src={tab.url}
            title={tab.title}
            allow="clipboard-read; clipboard-write; fullscreen"
            allowFullScreen
            className={`absolute inset-0 h-full w-full bg-white transition-opacity duration-200 ${
              isActive ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          />
        )
      })}

      {tabs.length === 0 && (
        <div className="grid h-full place-items-center text-sm text-white/40">No open tabs</div>
      )}

      {sidebarCollapsed && (
        <button
          type="button"
          onClick={onShowSidebar}
          aria-label="Show sidebar (Ctrl+B)"
          title="Show sidebar (Ctrl+B)"
          className="absolute left-3 top-3 z-20 grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-black/50 text-white/70 backdrop-blur-md transition-colors hover:bg-black/70 hover:text-white"
        >
          <PanelLeft size={15} strokeWidth={1.8} />
        </button>
      )}

      {notice && (
        <div
          role="status"
          className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/10 bg-black/70 px-3.5 py-1.5 text-[11px] text-white/70 backdrop-blur-md"
        >
          {notice}
        </div>
      )}
    </main>
  )
}
