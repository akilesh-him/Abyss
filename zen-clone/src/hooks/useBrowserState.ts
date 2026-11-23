import { useCallback, useReducer, useRef } from 'react'
import type { Workspace } from '../types'
import { createDefaultWorkspaces, createTab } from '../lib/defaults'
import { hostOf, toNavigableUrl } from '../lib/url'

type State = {
  workspaces: Workspace[]
  activeWorkspaceId: string
}

type Action =
  | { type: 'selectWorkspace'; workspaceId: string }
  | { type: 'selectTab'; tabId: string }
  | { type: 'newTab'; url: string }
  | { type: 'closeTab'; tabId: string }
  | { type: 'navigate'; tabId: string; url: string; title?: string }
  | { type: 'reload'; tabId: string }

/** Applies `fn` to the active workspace only — every action is workspace-scoped. */
function mapActiveWorkspace(state: State, fn: (workspace: Workspace) => Workspace): State {
  return {
    ...state,
    workspaces: state.workspaces.map((workspace) =>
      workspace.id === state.activeWorkspaceId ? fn(workspace) : workspace,
    ),
  }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'selectWorkspace': {
      if (!state.workspaces.some((workspace) => workspace.id === action.workspaceId)) return state
      return { ...state, activeWorkspaceId: action.workspaceId }
    }

    case 'selectTab':
      return mapActiveWorkspace(state, (workspace) =>
        workspace.tabs.some((tab) => tab.id === action.tabId) ? { ...workspace, activeTabId: action.tabId } : workspace,
      )

    case 'newTab':
      return mapActiveWorkspace(state, (workspace) => {
        const tab = createTab(action.url)
        return { ...workspace, tabs: [...workspace.tabs, tab], activeTabId: tab.id }
      })

    case 'closeTab':
      return mapActiveWorkspace(state, (workspace) => {
        if (workspace.tabs.length <= 1) return workspace
        const index = workspace.tabs.findIndex((tab) => tab.id === action.tabId)
        if (index === -1) return workspace
        const tabs = workspace.tabs.filter((tab) => tab.id !== action.tabId)
        const activeTabId =
          workspace.activeTabId === action.tabId ? tabs[Math.min(index, tabs.length - 1)].id : workspace.activeTabId
        return { ...workspace, tabs, activeTabId }
      })

    case 'navigate':
      return mapActiveWorkspace(state, (workspace) => ({
        ...workspace,
        tabs: workspace.tabs.map((tab) =>
          tab.id === action.tabId
            ? { ...tab, url: action.url, title: action.title ?? hostOf(action.url) }
            : tab,
        ),
      }))

    case 'reload':
      return mapActiveWorkspace(state, (workspace) => ({
        ...workspace,
        tabs: workspace.tabs.map((tab) =>
          tab.id === action.tabId ? { ...tab, reloadNonce: tab.reloadNonce + 1 } : tab,
        ),
      }))

    default:
      return state
  }
}

export function useBrowserState(homeUrl: string) {
  const [state, dispatch] = useReducer(reducer, homeUrl, (url): State => ({
    workspaces: createDefaultWorkspaces(url),
    activeWorkspaceId: 'personal',
  }))

  /** Live iframe elements, keyed by tab id, shared with the viewport. */
  const frames = useRef(new Map<string, HTMLIFrameElement>())

  const registerFrame = useCallback((tabId: string, element: HTMLIFrameElement | null) => {
    if (element) frames.current.set(tabId, element)
    else frames.current.delete(tabId)
  }, [])

  const activeWorkspace =
    state.workspaces.find((workspace) => workspace.id === state.activeWorkspaceId) ?? state.workspaces[0]
  const activeTab =
    activeWorkspace?.tabs.find((tab) => tab.id === activeWorkspace.activeTabId) ?? activeWorkspace?.tabs[0] ?? null

  const selectWorkspace = useCallback((workspaceId: string) => {
    dispatch({ type: 'selectWorkspace', workspaceId })
  }, [])

  const selectTab = useCallback((tabId: string) => {
    dispatch({ type: 'selectTab', tabId })
  }, [])

  /** Opens `url` in a new tab of the active workspace. */
  const openTab = useCallback((url: string) => {
    dispatch({ type: 'newTab', url })
  }, [])

  const closeTab = useCallback((tabId: string) => {
    dispatch({ type: 'closeTab', tabId })
  }, [])

  /** Navigates the active tab from address-bar text (URL or search query). */
  const navigate = useCallback(
    (input: string) => {
      if (!activeTab) return
      const url = toNavigableUrl(input)
      if (!url) return
      dispatch({ type: 'navigate', tabId: activeTab.id, url })
    },
    [activeTab],
  )

  const reload = useCallback(
    (tabId?: string) => {
      const target = tabId ?? activeTab?.id
      if (target) dispatch({ type: 'reload', tabId: target })
    },
    [activeTab],
  )

  /**
   * Embedded engines are cross-origin, so their history is opaque to us.
   * Returns false when the browser blocks the call, letting the UI explain why.
   */
  const traverse = useCallback(
    (delta: -1 | 1): boolean => {
      if (!activeTab) return false
      const frame = frames.current.get(activeTab.id)
      if (!frame?.contentWindow) return false
      try {
        if (delta === -1) frame.contentWindow.history.back()
        else frame.contentWindow.history.forward()
        return true
      } catch {
        return false
      }
    },
    [activeTab],
  )

  const goBack = useCallback(() => traverse(-1), [traverse])
  const goForward = useCallback(() => traverse(1), [traverse])

  return {
    workspaces: state.workspaces,
    activeWorkspaceId: state.activeWorkspaceId,
    activeWorkspace,
    activeTab,
    selectWorkspace,
    selectTab,
    openTab,
    closeTab,
    navigate,
    reload,
    goBack,
    goForward,
    registerFrame,
  }
}
