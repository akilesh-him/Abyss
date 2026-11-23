export type Tab = {
  id: string
  title: string
  url: string
  /** Bumped to force the iframe to reload without changing the URL. */
  reloadNonce: number
}

export type WorkspaceIcon = 'user' | 'briefcase' | 'flask'

export type Workspace = {
  id: string
  name: string
  icon: WorkspaceIcon
  tabs: Tab[]
  activeTabId: string
}

export type Essential = {
  id: string
  label: string
  url: string
}

export type Settings = {
  accent: string
  homeUrl: string
}
