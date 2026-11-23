import { useEffect, useState } from 'react'
import { Globe, Plus, X } from 'lucide-react'
import type { Tab } from '../types'
import { faviconFor } from '../lib/url'

function TabFavicon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false)
  const src = faviconFor(url)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) return <Globe size={13} strokeWidth={1.7} className="shrink-0 text-white/40" />

  return (
    <img
      src={src}
      alt=""
      width={13}
      height={13}
      loading="lazy"
      className="shrink-0 rounded-[2px]"
      onError={() => setFailed(true)}
    />
  )
}

type TabListProps = {
  tabs: Tab[]
  activeTabId: string
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onNewTab: () => void
}

/** Vertical tabs for the active workspace. */
export function TabList({ tabs, activeTabId, onSelectTab, onCloseTab, onNewTab }: TabListProps) {
  return (
    <section aria-label="Open tabs" className="mt-1">
      <ul className="flex flex-col gap-0.5">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          return (
            <li key={tab.id} className="group relative">
              <button
                type="button"
                onClick={() => onSelectTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                title={tab.url}
                className={`relative flex w-full items-center gap-2 rounded-md py-[7px] pl-2.5 pr-7 text-left text-[12px] transition-colors duration-150 ${
                  isActive
                    ? 'bg-white/[0.09] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]'
                    : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-3.5 w-[2px] -translate-y-1/2 rounded-full bg-[var(--accent)]" />
                )}
                <TabFavicon url={tab.url} />
                <span className="truncate">{tab.title}</span>
              </button>

              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={() => onCloseTab(tab.id)}
                  aria-label={`Close ${tab.title}`}
                  title="Close tab"
                  className={`absolute right-1 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-white/50 transition-opacity duration-150 hover:bg-white/15 hover:text-white focus-visible:opacity-100 ${
                    isActive ? 'opacity-60' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <X size={12} strokeWidth={2} />
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        onClick={onNewTab}
        className="mt-1.5 flex w-full items-center gap-2 rounded-md px-2.5 py-[7px] text-left text-[12px] text-white/45 transition-colors duration-150 hover:bg-white/[0.05] hover:text-white/80"
      >
        <Plus size={13} strokeWidth={1.9} className="shrink-0" />
        <span>New tab</span>
      </button>
    </section>
  )
}
