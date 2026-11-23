import { useCallback, useEffect, useRef, useState } from 'react'
import { BrowserViewport } from './components/BrowserViewport'
import { Sidebar } from './components/Sidebar'
import { SettingsModal } from './components/SettingsModal'
import { useBrowserState } from './hooks/useBrowserState'
import { useSettings } from './hooks/useSettings'
import { useSidebar } from './hooks/useSidebar'
import { ESSENTIALS } from './lib/defaults'

const SIDEBAR_WIDTH = 250
const GAP = 8
const HISTORY_NOTICE = 'The embedded engine controls its own history'

export default function App() {
  const { settings, setAccent, setHomeUrl } = useSettings()
  const browser = useBrowserState(settings.homeUrl)
  const sidebar = useSidebar()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<number | null>(null)

  const flashNotice = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2600)
  }, [])

  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    },
    [],
  )

  const openNewTab = useCallback(() => browser.openTab(settings.homeUrl), [browser, settings.homeUrl])

  const goBack = useCallback(() => {
    if (!browser.goBack()) flashNotice(HISTORY_NOTICE)
  }, [browser, flashNotice])

  const goForward = useCallback(() => {
    if (!browser.goForward()) flashNotice(HISTORY_NOTICE)
  }, [browser, flashNotice])

  const sidebarProps = {
    workspace: browser.activeWorkspace,
    workspaces: browser.workspaces,
    essentials: ESSENTIALS,
    addons: [],
    addonContext: {
      workspace: browser.activeWorkspace,
      activeTab: browser.activeTab,
      navigate: browser.navigate,
      openTab: browser.openTab,
      reload: () => browser.reload(),
    },
    onToggle: sidebar.toggle,
    onSelectWorkspace: browser.selectWorkspace,
    onSelectTab: browser.selectTab,
    onCloseTab: browser.closeTab,
    onNewTab: openNewTab,
    onNavigate: browser.navigate,
    onOpenEssential: browser.openTab,
    onBack: goBack,
    onForward: goForward,
    onReload: () => browser.reload(),
    onOpenSettings: () => setSettingsOpen(true),
  }

  return (
    <div className="relative flex h-screen w-screen gap-2 overflow-hidden bg-[#111113] p-2">
      {/* In-flow sidebar column: animates 250px <-> 0px */}
      <div
        className="zen-ease h-full shrink-0 overflow-hidden"
        style={{
          width: sidebar.open ? SIDEBAR_WIDTH : 0,
          marginRight: sidebar.open ? 0 : -GAP,
        }}
        inert={!sidebar.open}
        aria-hidden={!sidebar.open}
      >
        <Sidebar {...sidebarProps} expanded={sidebar.open} />
      </div>

      <BrowserViewport
        tabs={browser.activeWorkspace.tabs}
        activeTabId={browser.activeWorkspace.activeTabId}
        registerFrame={browser.registerFrame}
        sidebarCollapsed={!sidebar.open}
        onShowSidebar={sidebar.toggle}
        notice={notice}
      />

      {/* 8px hover trigger zone for compact mode */}
      {!sidebar.open && !sidebar.revealed && (
        <div
          className="absolute left-0 top-0 z-30 h-full w-2"
          onMouseEnter={sidebar.showFloating}
          aria-hidden
        />
      )}

      {/* Compact mode: floats over the viewport while hovered */}
      {!sidebar.open && sidebar.revealed && (
        <div
          className="zen-float-in absolute bottom-2 left-2 top-2 z-40 w-[250px] overflow-hidden rounded-xl zen-panel--floating"
          onMouseEnter={sidebar.showFloating}
          onMouseLeave={sidebar.hideFloating}
        >
          <Sidebar {...sidebarProps} expanded={false} />
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onAccentChange={setAccent}
        onHomeUrlChange={setHomeUrl}
      />
    </div>
  )
}
