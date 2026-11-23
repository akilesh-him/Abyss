import type { Essential, Tab, Workspace } from '../types'
import { hostOf } from './url'

/** Default browser engine shown in the viewport. */
export const DEFAULT_HOME_URL = 'https://developer.puter.com/labs/firefox-wasm/'

export const STORAGE_KEY = 'zen-clone.settings.v1'

let counter = 0
export function newId(prefix: string): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`
}

export function createTab(url: string, title?: string): Tab {
  return {
    id: newId('tab'),
    url,
    title: title ?? hostOf(url),
    reloadNonce: 0,
  }
}

export const ESSENTIALS: Essential[] = [
  { id: 'github', label: 'GitHub', url: 'https://github.com' },
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'reddit', label: 'Reddit', url: 'https://www.reddit.com' },
  { id: 'wikipedia', label: 'Wikipedia', url: 'https://www.wikipedia.org' },
  { id: 'hn', label: 'Hacker News', url: 'https://news.ycombinator.com' },
  { id: 'mail', label: 'Mail', url: 'https://mail.google.com' },
]

function makeWorkspace(
  id: string,
  name: string,
  icon: Workspace['icon'],
  urls: Array<[string, string]>,
): Workspace {
  const tabs = urls.map(([url, title]) => createTab(url, title))
  return { id, name, icon, tabs, activeTabId: tabs[0].id }
}

/** Three starter workspaces, each with its own tab set. */
export function createDefaultWorkspaces(homeUrl: string): Workspace[] {
  return [
    makeWorkspace('personal', 'Personal', 'user', [
      [homeUrl, 'Firefox engine'],
      ['https://github.com', 'GitHub'],
      ['https://www.reddit.com', 'Reddit'],
    ]),
    makeWorkspace('work', 'Work', 'briefcase', [
      ['https://www.notion.so', 'Notion'],
      ['https://dash.cloudflare.com', 'Cloudflare'],
    ]),
    makeWorkspace('research', 'Research', 'flask', [
      ['https://arxiv.org', 'arXiv'],
      ['https://developer.mozilla.org', 'MDN'],
      ['https://news.ycombinator.com', 'Hacker News'],
    ]),
  ]
}
