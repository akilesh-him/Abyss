/* Zen Browser layout — body[data-layout="zen"].
 *
 * A full-viewport browser shell in the style of Zen Browser: a collapsible,
 * hover-revealable glass sidebar with workspaces, vertical tabs and pinned
 * essentials, and a viewport that renders pages through the site's proxy
 * engine (window.SlipstreamProxy), falling back to a plain iframe.
 *
 * Everything is scoped to #v-zen; the rest of the site is untouched.
 */
const ROOT_ID = 'zen-layout-root'
/** Search engines the sidebar can switch between; also used for address-bar queries. */
const SEARCH_ENGINES = [
  { id: 'google', label: 'Google', host: 'www.google.com', query: 'https://www.google.com/search?q=' },
  { id: 'bing', label: 'Bing', host: 'www.bing.com', query: 'https://www.bing.com/search?q=' },
  { id: 'yahoo', label: 'Yahoo!', host: 'search.yahoo.com', query: 'https://search.yahoo.com/search?p=' },
  { id: 'yandex', label: 'Yandex', host: 'yandex.com', query: 'https://yandex.com/search/?text=' },
  { id: 'duckduckgo', label: 'DuckDuckGo', host: 'duckduckgo.com', query: 'https://html.duckduckgo.com/html/?q=' },
]
const ENGINE_KEY = 'stash_zen_engine'
const HIDE_DELAY = 140

const svg = (paths, size = 15) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

const ICON = {
  panel: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
  back: svg('<path d="M19 12H5m7-7-7 7 7 7"/>'),
  forward: svg('<path d="M5 12h14m-7-7 7 7-7 7"/>'),
  reload: svg('<path d="M21 12a9 9 0 1 1-3.5-7.1"/><path d="M21 3v6h-6"/>'),
  search: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>', 13),
  arrow: svg('<path d="M5 12h14m-7-7 7 7-7 7"/>', 16),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 14),
  briefcase: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>', 14),
  flask: svg('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>', 14),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 14),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 13),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', 12),
  chevronRight: svg('<path d="m9 6 6 6-6 6"/>', 12),
  check: svg('<path d="m5 13 4 4 10-10"/>', 13),
  film: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>', 14),
  note: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', 14),
  pad: svg('<path d="M7 8h10a5 5 0 0 1 5 5 5 5 0 0 1-5 5H7a5 5 0 0 1-5-5 5 5 0 0 1 5-5Z"/><path d="M7 12v3M5.5 13.5h3M16 12.5h.01M18 15h.01"/>', 14),
}

const FAVICON_URL = 'https://icons.duckduckgo.com/ip3/'
const FALLBACK_ICON_URL = 'https://www.google.com/s2/favicons?sz=64&domain='

/** The three pinned essentials at the top of the sidebar. */
const SITES = [
  { id: 'github', label: 'GitHub', mark: 'G', url: 'https://github.com' },
  { id: 'discord', label: 'Discord', mark: 'D', url: 'https://discord.com' },
  { id: 'youtube', label: 'YouTube', mark: 'Y', url: 'https://www.youtube.com' },
]

const essentialMarkup = (item) => {
  const host = hostOf(item.url)
  const src = `${FAVICON_URL}${encodeURIComponent(host)}.ico`
  return `<button type="button" class="zenl-essential" data-essential="${item.url}" title="${escapeHtml(item.url)}"><span class="zenl-essential-ico"><img class="zenl-essential-fav" src="${src}" data-host="${escapeHtml(host)}" alt="" width="22" height="22" loading="lazy"><b hidden>${item.mark}</b></span><span>${escapeHtml(item.label)}</span></button>`
}

/**
 * Abyss's own pages, hosted inside the Zen viewport so they keep this layout's
 * chrome instead of dropping back to the site's classic pages.
 */
const PAGES = [
  { id: 'movies', label: 'Movies', view: 'v-movies', icon: 'film' },
  { id: 'music', label: 'Music', view: 'v-music', icon: 'note' },
  { id: 'games', label: 'Games', view: 'v-games', icon: 'pad' },
]

const pageMarkup = (page) =>
  `<button type="button" class="zenl-page" data-page="${page.id}" title="Open ${escapeHtml(page.label)}">
    <span class="zenl-page-ico" aria-hidden="true">${ICON[page.icon]}</span>
    <span class="zenl-page-name">${escapeHtml(page.label)}</span>
    ${ICON.chevronRight}
  </button>`

const WORKSPACE_ICONS = { user: ICON.user, briefcase: ICON.briefcase, flask: ICON.flask }

/* ------------------------------------------------------------------ helpers */
const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function readEngine() {
  try {
    const saved = localStorage.getItem(ENGINE_KEY)
    if (SEARCH_ENGINES.some((engine) => engine.id === saved)) return saved
  } catch {
    /* storage blocked; fall through to the default */
  }
  return SEARCH_ENGINES[0].id
}

/** Address-bar text -> a safe http(s) URL, or a search query. */
function toUrl(input) {
  const raw = String(input || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return ''
  if (/^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i.test(raw) || raw.startsWith('localhost')) return 'https://' + raw
  return activeEngine().query + encodeURIComponent(raw)
}

class FallbackHistory {
  constructor() {
    this.entries = []
    this.position = -1
  }
  visit(url) {
    if (!url || this.entries[this.position] === url) return
    this.entries = this.entries.slice(0, this.position + 1)
    this.entries.push(url)
    this.position = this.entries.length - 1
  }
  move(direction) {
    const next = this.position + direction
    if (next < 0 || next >= this.entries.length) return null
    this.position = next
    return this.entries[next]
  }
  get canBack() {
    return this.position > 0
  }
  get canForward() {
    return this.position < this.entries.length - 1
  }
}

let uid = 0
const nextId = (prefix) => `${prefix}-${Date.now().toString(36)}-${(uid += 1).toString(36)}`

/**
 * kind: 'proxy' pages load through Abyss's proxy, 'page' hosts one of Abyss's
 * own views inside the Zen viewport.
 */
function makeTab(url, title, kind = 'proxy') {
  return { id: nextId('zt'), url, title: title || 'New tab', history: null, kind }
}

const makePageTab = (page) =>
  Object.assign(makeTab(`abyss://${page.id}`, page.label, 'page'), { pageId: page.id })

function makeWorkspace(id, name, icon, tabs) {
  const list = tabs.map(([url, title, kind]) => makeTab(url, title, kind))
  return { id, name, icon, tabs: list, activeTabId: list[0].id }
}

const historyOf = (tab) => {
  if (!tab.history) tab.history = window.SlipstreamFrameHistory ? new window.SlipstreamFrameHistory() : new FallbackHistory()
  return tab.history
}

/* -------------------------------------------------------------------- state */
const state = {
  // Every workspace opens with a single blank tab — nothing is preloaded.
  workspaces: [
    makeWorkspace('personal', 'Personal', 'user', [['', 'New tab']]),
    makeWorkspace('work', 'Work', 'briefcase', [['', 'New tab']]),
    makeWorkspace('research', 'Research', 'flask', [['', 'New tab']]),
  ],
  activeWorkspaceId: 'personal',
  engine: readEngine(),
  open: true,
  revealed: false,
}

const activeEngine = () => SEARCH_ENGINES.find((engine) => engine.id === state.engine) || SEARCH_ENGINES[0]

const currentWorkspace = () => state.workspaces.find((w) => w.id === state.activeWorkspaceId) || state.workspaces[0]
const currentTab = () => {
  const workspace = currentWorkspace()
  return workspace.tabs.find((t) => t.id === workspace.activeTabId) || workspace.tabs[0] || null
}

/* --------------------------------------------------------------------- dom */
let root = null
let frame = null
let startPanel = null
let addressInput = null
let tabsEl = null
let stripEl = null
let siteChipEl = null
let chipImg = null
let chipHost = null
let switcherEl = null
let pageHostEl = null
let themeEl = null
let noticeEl = null
let edgeEl = null
let revealEl = null
let modalEl = null

let client = null
let loadedTabId = null
let hideTimer = 0
let noticeTimer = 0
/* Site views (Movies, Music, Games) are lent to the Zen viewport while their
 * tab is active; these remember where each one belongs in the main app. */
let hostedView = null
const viewHomes = new Map()

const TEMPLATE = `
  <div class="zenl-col">
    <aside class="zenl-panel zenl-sidebar" aria-label="Zen sidebar">
      <div class="zenl-brandrow">
        <b>Abyss</b>
        <span>zen</span>
      </div>
      <div class="zenl-scroll">
        <section aria-label="Pinned essentials">
          <h2 class="zenl-label">Essentials</h2>
          <div class="zenl-essentials">
            ${SITES.map(essentialMarkup).join('')}
          </div>
        </section>
        <div class="zenl-ws-head">
          <h2 class="zenl-label" id="zenl-ws-name">Personal</h2>
          <em id="zenl-tabcount">1</em>
        </div>
        <ul class="zenl-tabs" id="zenl-tabs" aria-label="Open tabs"></ul>
        <section aria-label="Search engine" class="zenl-sengine-sec">
          <h2 class="zenl-label">Search with</h2>
          <div class="zenl-sengines" id="zenl-engines" role="radiogroup" aria-label="Search engine"></div>
        </section>
        <section aria-label="Pages and apps">
          <h2 class="zenl-label" style="margin-top:12px">Pages</h2>
          <div class="zenl-pages" id="zenl-pages">${PAGES.map(pageMarkup).join('')}</div>
        </section>
      </div>
      <div class="zenl-footer" id="zenl-switcher"></div>
    </aside>
  </div>

  <section class="zenl-browser" aria-label="Browser">
    <div class="zenl-tabbar">
      <button type="button" class="zenl-icon zenl-menubtn" id="zenl-toggle" aria-label="Toggle sidebar (Ctrl+B)" title="Toggle sidebar (Ctrl+B)">${ICON.panel}</button>
      <ul class="zenl-strip" id="zenl-strip" aria-label="Tabs"></ul>
      <button type="button" class="zenl-icon zenl-plus" id="zenl-strip-new" aria-label="New tab" title="New tab">${ICON.plus}</button>
    </div>
    <div class="zenl-toolbar">
      <button type="button" class="zenl-icon" id="zenl-back" aria-label="Back" title="Back">${ICON.back}</button>
      <button type="button" class="zenl-icon" id="zenl-forward" aria-label="Forward" title="Forward">${ICON.forward}</button>
      <button type="button" class="zenl-icon" id="zenl-reload" aria-label="Reload tab" title="Reload tab">${ICON.reload}</button>
      <form class="zenl-addr" id="zenl-addr-form" role="search" autocomplete="off">
        ${ICON.search}
        <input id="zenl-addr" placeholder="Search or enter address" aria-label="Address and search bar" spellcheck="false"/>
        <button type="submit" class="zenl-go" aria-label="Go" title="Go">${ICON.arrow}</button>
      </form>
      <button type="button" class="zenl-sitechip" id="zenl-sitechip" title="Open this page in a real browser tab">
        <span class="zenl-chip-ico"><img class="zenl-chip-fav" id="zenl-chip-img" alt="" width="16" height="16" hidden/><span class="zenl-chip-dot" aria-hidden="true"></span></span>
        <span class="zenl-chip-host" id="zenl-chip-host">New tab</span>
        ${ICON.chevron}
      </button>
    </div>
    <main class="zenl-viewport">
    <iframe class="zenl-frame" id="zenl-frame" title="Zen tab" allow="fullscreen; autoplay; clipboard-write; encrypted-media" referrerpolicy="no-referrer" hidden></iframe>
    <div class="zenl-siteview" id="zenl-siteview" hidden></div>
    <section class="zenl-start" id="zenl-start">
      <div class="zenl-start-inner">
        <p class="zenl-eyebrow">Zen layout</p>
        <div class="zenl-brand" id="zenl-brand" role="img" aria-label="Abyss">
          <span class="zenl-brand-wash" aria-hidden="true"></span>
          <span class="zenl-brand-3d" aria-hidden="true">
            <span class="zenl-brand-face zenl-brand-seal" data-text="渊">渊</span>
            <span class="zenl-brand-face zenl-brand-word" data-text="Abyss">Abyss</span>
          </span>
        </div>
        <form class="zenl-start-form" id="zenl-start-form" role="search">
          <input id="zenl-start-input" type="search" placeholder="Search the web or enter a website" aria-label="Search the web or enter a website" spellcheck="false"/>
          <button type="submit" aria-label="Go">${ICON.arrow}</button>
        </form>
        <p class="zenl-start-hint">Pages open through Abyss's proxy engine. Ctrl+B toggles the sidebar.</p>
      </div>
    </section>
    <button type="button" class="zenl-reveal" id="zenl-reveal" aria-label="Show sidebar (Ctrl+B)" title="Show sidebar (Ctrl+B)" hidden>${ICON.panel}</button>
    <div class="zenl-toast" id="zenl-toast" role="status" aria-live="polite" hidden></div>
    </main>
  </section>

  <div class="zenl-edge" id="zenl-edge" aria-hidden="true"></div>

  <div class="zenl-modal" id="zenl-modal" hidden>
    <div class="zenl-modal-card" role="dialog" aria-modal="true" aria-label="Zen layout settings">
      <div class="zenl-modal-head">
        <h2>Zen layout</h2>
        <button type="button" class="zenl-icon" id="zenl-modal-close" aria-label="Close">${svg('<path d="M6 6l12 12M18 6 6 18"/>', 14)}</button>
      </div>
      <div class="zenl-modal-body">
        <section>
          <h3>Theme</h3>
          <div class="zenl-themes" id="zenl-themes"></div>
        </section>
        <section>
          <h3>Shortcuts</h3>
          <div class="zenl-shortcuts">
            <div><span>Toggle sidebar</span><kbd>Ctrl / Cmd + B</kbd></div>
            <div><span>New tab</span><kbd>Ctrl / Cmd + T</kbd></div>
            <div><span>Close tab</span><kbd>Ctrl / Cmd + W</kbd></div>
          </div>
        </section>
        <p class="zenl-modal-note">Proxy tabs share one viewport: switching a tab loads its URL through the same engine. Favicons come from each site's domain.</p>
        <button type="button" class="zenl-exit" id="zenl-exit">Leave Zen layout and open settings</button>
      </div>
    </div>
  </div>
`

/* ------------------------------------------------------------------ render */
/** Real favicon per tab, with a monogram fallback (two icon services). */
function tabIcon(tab) {
  if (tab.kind === 'page') {
    const page = PAGES.find((item) => item.id === tab.pageId)
    if (page) return `<span class="zenl-tab-mark zenl-tab-mark--page">${ICON[page.icon]}</span>`
  }
  const initial = escapeHtml((tab.title || 'N').trim().charAt(0).toUpperCase())
  const host = tab.url ? hostOf(tab.url) : ''
  if (!host) return `<span class="zenl-tab-mark">${initial}</span>`
  const src = `${FAVICON_URL}${encodeURIComponent(host)}.ico`
  return `<span class="zenl-tab-ico"><img class="zenl-tab-fav" src="${src}" data-host="${escapeHtml(host)}" alt="" loading="lazy" width="14" height="14"><span class="zenl-tab-mark" hidden>${initial}</span></span>`
}

/* ---------------------------------------------------------------- engines */
function renderEngines() {
  const list = root && root.querySelector('#zenl-engines')
  if (!list) return
  list.innerHTML = SEARCH_ENGINES.map((engine) => {
    const on = engine.id === state.engine
    const src = `${FAVICON_URL}${encodeURIComponent(engine.host)}.ico`
    return `<button type="button" class="zenl-sengine${on ? ' is-on' : ''}" data-engine="${engine.id}" role="radio" aria-checked="${on}" title="Search with ${escapeHtml(engine.label)}"><span class="zenl-sengine-ico"><img class="zenl-sengine-fav" src="${src}" alt="" width="14" height="14" loading="lazy"><span class="zenl-sengine-dot" aria-hidden="true"></span></span><span class="zenl-sengine-name">${escapeHtml(engine.label)}</span><span class="zenl-sengine-check" aria-hidden="true">${ICON.check}</span></button>`
  }).join('')
  const label = activeEngine().label
  if (addressInput) addressInput.placeholder = `Search with ${label} or enter address`
  const startInput = root.querySelector('#zenl-start-input')
  if (startInput) startInput.placeholder = `Search with ${label} or enter a website`
}

function setEngine(id) {
  if (!SEARCH_ENGINES.some((engine) => engine.id === id) || id === state.engine) return
  state.engine = id
  try {
    localStorage.setItem(ENGINE_KEY, id)
  } catch {
    /* private mode: keep it for this session only */
  }
  renderEngines()
  notice(`Searching with ${activeEngine().label}`)
}

function renderTabs() {
  const workspace = currentWorkspace()
  const markup = workspace.tabs
    .map((tab) => {
      const active = tab.id === workspace.activeTabId
      const close =
        workspace.tabs.length > 1
          ? `<button type="button" class="zenl-tab-close" data-tab-close="${tab.id}" aria-label="Close ${escapeHtml(tab.title)}" title="Close tab">×</button>`
          : ''
      return `<li>
        <button type="button" class="zenl-tab" data-tab-id="${tab.id}" aria-current="${active ? 'page' : 'false'}" title="${escapeHtml(tab.url || tab.title)}">
          ${tabIcon(tab)}
          <span class="zenl-tab-name">${escapeHtml(tab.title)}</span>
        </button>${close}
      </li>`
    })
    .join('')

  tabsEl.innerHTML = markup
  // The horizontal strip and the vertical list render the same tabs.
  if (stripEl) stripEl.innerHTML = markup

  const nameEl = root.querySelector('#zenl-ws-name')
  const countEl = root.querySelector('#zenl-tabcount')
  if (nameEl) nameEl.textContent = workspace.name
  if (countEl) countEl.textContent = String(workspace.tabs.length)
}

function renderSwitcher() {
  switcherEl.innerHTML =
    state.workspaces
      .map(
        (workspace) =>
          `<button type="button" class="zenl-ws" data-workspace-id="${workspace.id}" aria-label="${escapeHtml(workspace.name)} workspace" aria-pressed="${workspace.id === state.activeWorkspaceId}" title="${escapeHtml(workspace.name)} · ${workspace.tabs.length} tab${workspace.tabs.length === 1 ? '' : 's'}">${WORKSPACE_ICONS[workspace.icon] || ICON.user}</button>`,
      )
      .join('') +
    `<button type="button" class="zenl-icon zenl-gear" id="zenl-gear" aria-label="Zen settings" title="Zen settings">${ICON.gear}</button>`
}

function updateAddressBar() {
  const tab = currentTab()
  if (addressInput) {
    addressInput.placeholder = `Search with ${activeEngine().label} or enter address`
    if (document.activeElement !== addressInput) addressInput.value = tab ? tab.url : ''
  }
  updateSiteChip()
}

function updateSiteChip() {
  const tab = currentTab()
  if (!siteChipEl) return
  const page = !!tab && tab.kind === 'page'
  const host = page ? `Abyss · ${tab.title}` : tab && tab.url ? hostOf(tab.url) : 'New tab'
  if (chipHost) chipHost.textContent = host
  if (!chipImg) return
  if (!tab || !tab.url || page) {
    chipImg.hidden = true
    chipImg.removeAttribute('src')
    return
  }
  const src = `${FAVICON_URL}${encodeURIComponent(host)}.ico`
  if (chipImg.getAttribute('src') !== src) chipImg.src = src
  chipImg.dataset.host = host
  chipImg.hidden = false
}

function notice(message) {
  if (!noticeEl) return
  noticeEl.textContent = message
  noticeEl.hidden = false
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    noticeEl.hidden = true
  }, 2600)
}

function applySidebar() {
  root.classList.toggle('is-collapsed', !state.open)
  root.classList.toggle('is-revealed', !state.open && state.revealed)
  if (edgeEl) edgeEl.hidden = state.open
  if (revealEl) revealEl.hidden = state.open
}

/* ---------------------------------------------------------------- viewport */
function hideFrames() {
  restorePage()
  if (frame) frame.hidden = true
  if (startPanel) startPanel.hidden = true
  if (pageHostEl) pageHostEl.hidden = true
}

/** Hands a hosted site view back to the app column, hidden as it was. */
function restorePage() {
  if (!hostedView) return
  const home = viewHomes.get(hostedView)
  hostedView.hidden = true
  if (home && home.parent) home.parent.insertBefore(hostedView, home.next)
  viewHomes.delete(hostedView)
  hostedView = null
}

/**
 * Shows one of Abyss's own pages inside the viewport. The real view element is
 * moved in (not copied), so the page keeps its own JS, state and styling.
 */
function showPage(tab) {
  const page = PAGES.find((item) => item.id === tab.pageId)
  const view = page ? document.getElementById(page.view) : null
  if (!page || !view || !pageHostEl) return showStart()
  hideFrames()
  if (!viewHomes.has(view)) viewHomes.set(view, { parent: view.parentNode, next: view.nextSibling })
  view.hidden = false
  pageHostEl.hidden = false
  pageHostEl.appendChild(view)
  hostedView = view
  const shell = document.getElementById('v-zen')
  if (shell) shell.hidden = false
  // Pages listen for this to build lazily (the games grid does).
  window.dispatchEvent(new CustomEvent('slipstreamnavigate', { detail: { view: page.view } }))
  if (page.id === 'movies' && window.AbyssMovies) window.AbyssMovies.mount()
  if (page.id === 'music' && window.AbyssMusic) window.AbyssMusic.mount()
}

/** Replays the painted-mark -> wordmark reveal each time the start page shows. */
function playBrand() {
  const brand = root && root.querySelector('#zenl-brand')
  if (!brand || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  brand.classList.remove('is-playing')
  void brand.offsetWidth
  brand.classList.add('is-playing')
}

function showStart() {
  hideFrames()
  if (startPanel) startPanel.hidden = false
  playBrand()
}

function showFrame() {
  hideFrames()
  if (frame) frame.hidden = false
}

function onFrameUrl(event) {
  const url = event && event.url
  if (!url) return
  const tab = currentTab()
  // Only the proxied tab that owns this frame may be updated; a late event must
  // never rename the tab that replaced it.
  if (!tab || tab.kind !== 'proxy' || tab.id !== loadedTabId) return
  if (tab.url === url) return
  tab.url = String(url)
  tab.title = hostOf(url)
  historyOf(tab).visit(tab.url)
  updateAddressBar()
  renderTabs()
}

/** Search query carried by a results URL, from whichever parameter it uses. */
function queryOf(url) {
  try {
    const params = new URL(url).searchParams
    return params.get('q') || params.get('p') || params.get('text') || params.get('query') || ''
  } catch {
    return ''
  }
}

/**
 * The relay behind the proxy refuses some search engines: Yahoo answers with a
 * bare "nope" page, Google bounces to /sorry, Yandex to a captcha. Treat those
 * as a failed search instead of showing the raw error page.
 */
function blockedByEngine(tab) {
  if (/google\.[^/]+\/sorry|yandex\.[^/]+\/showcaptcha/i.test(tab.url || '')) return true
  let doc = null
  try {
    doc = frame && frame.contentDocument
  } catch {
    return false
  }
  if (!doc || !doc.body) return false
  const only = doc.body.children.length === 1 ? doc.body.firstElementChild : null
  if (!only || only.tagName !== 'PRE') return false
  const text = (doc.body.innerText || '').trim()
  return text.length < 120 && /^(nope|error|blocked|forbidden|denied)$/i.test(text)
}

/** Same query, on the one engine the relay reliably serves. */
function retryOnDuckDuckGo(tab) {
  // Redirects to a bot wall can rewrite the URL, so keep the query typed.
  const query = tab.query || queryOf(tab.url)
  if (!query || /duckduckgo\.com/i.test(tab.url)) return false
  tab.blocked = true
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
  tab.url = url
  tab.title = 'DuckDuckGo'
  historyOf(tab).visit(url)
  updateAddressBar()
  renderTabs()
  notice(`${activeEngine().label} blocked the proxy — searched with DuckDuckGo`)
  loadUrl(tab, url)
  return true
}

const ENGINE_HOST = /(^|\.)(google|bing|yahoo|yandex|duckduckgo)\.[a-z.]+$/i

/** A search URL whose document never painted anything at all. */
function emptySearchPage(tab) {
  if (!tab.url || !queryOf(tab.url) || !ENGINE_HOST.test(hostOf(tab.url))) return false
  let doc = null
  try {
    doc = frame && frame.contentDocument
  } catch {
    return false
  }
  if (!doc || !doc.body) return false
  return doc.body.children.length === 0 && !(doc.body.textContent || '').trim()
}

function onFrameLoad(allowBlank) {
  const tab = currentTab()
  if (!tab || tab.kind !== 'proxy' || tab.id !== loadedTabId || tab.blocked) return
  if (blockedByEngine(tab) || (allowBlank && emptySearchPage(tab))) retryOnDuckDuckGo(tab)
}

async function loadUrl(tab, url) {
  loadedTabId = tab.id
  showFrame()
  if (!window.SlipstreamProxy || typeof window.SlipstreamProxy.createFrame !== 'function') {
    frame.src = url
    return
  }
  try {
    if (!client) {
      client = await window.SlipstreamProxy.createFrame(frame, url)
      if (client && client.addEventListener) client.addEventListener('urlchange', onFrameUrl)
    }
    if (client && typeof client.go === 'function') client.go(url)
    else frame.src = url
  } catch (error) {
    client = null
    showStart()
    notice((error && error.message) || 'That page could not be opened')
  }
}

function openInFrame(tab) {
  if (tab && tab.url) loadUrl(tab, tab.url)
  else {
    loadedTabId = tab ? tab.id : null
    showStart()
  }
}

function activateTab(tab) {
  if (!tab) {
    loadedTabId = null
    showStart()
    return
  }
  if (tab.kind === 'page') {
    loadedTabId = null
    showPage(tab)
    return
  }
  openInFrame(tab)
}

function navigate(input) {
  const url = toUrl(input)
  if (!url) return
  const tab = currentTab()
  if (!tab) return
  if (tab.kind === 'page') {
    // Typing a new address turns the hosted page into a normal proxied tab.
    restorePage()
    tab.kind = 'proxy'
    delete tab.pageId
  }
  tab.url = url
  tab.title = hostOf(url)
  delete tab.blocked
  tab.query = queryOf(url)
  historyOf(tab).visit(url)
  updateAddressBar()
  renderTabs()
  loadUrl(tab, url)
}

function openTab(url) {
  const workspace = currentWorkspace()
  const tab = makeTab(url || '', url ? hostOf(url) : 'New tab')
  workspace.tabs.push(tab)
  workspace.activeTabId = tab.id
  if (url) historyOf(tab).visit(url)
  renderTabs()
  renderSwitcher()
  updateAddressBar()
  activateTab(tab)
}

/** Opens (or re-focuses) an Abyss page as a tab in this layout. */
function openPage(pageId) {
  const page = PAGES.find((item) => item.id === pageId)
  if (!page) return
  const workspace = currentWorkspace()
  const existing = workspace.tabs.find((tab) => tab.kind === 'page' && tab.pageId === page.id)
  if (existing) return selectTab(existing.id)
  const tab = makePageTab(page)
  workspace.tabs.push(tab)
  workspace.activeTabId = tab.id
  renderTabs()
  renderSwitcher()
  updateAddressBar()
  activateTab(tab)
}

function selectTab(id) {
  const workspace = currentWorkspace()
  const tab = workspace.tabs.find((item) => item.id === id)
  if (!tab) return
  workspace.activeTabId = tab.id
  renderTabs()
  updateAddressBar()
  activateTab(tab)
}

function closeTab(id) {
  const workspace = currentWorkspace()
  if (workspace.tabs.length <= 1) return
  const index = workspace.tabs.findIndex((tab) => tab.id === id)
  if (index === -1) return
  workspace.tabs.splice(index, 1)
  renderSwitcher()
  if (workspace.activeTabId === id) {
    const next = workspace.tabs[Math.min(index, workspace.tabs.length - 1)]
    workspace.activeTabId = next.id
    activateTab(next)
  }
  renderTabs()
  updateAddressBar()
}

function selectWorkspace(id) {
  if (!state.workspaces.some((workspace) => workspace.id === id)) return
  state.activeWorkspaceId = id
  renderTabs()
  renderSwitcher()
  updateAddressBar()
  activateTab(currentTab())
}

function step(direction) {
  const tab = currentTab()
  if (!tab) return
  if (tab.kind === 'page') return
  const url = historyOf(tab).move(direction)
  if (!url) return
  tab.url = url
  tab.title = hostOf(url)
  updateAddressBar()
  renderTabs()
  showFrame()
  if (client && typeof client.go === 'function') client.go(url)
  else if (frame) frame.src = url
}

function reload() {
  const tab = currentTab()
  if (!tab) return
  if (tab.kind === 'page') {
    showPage(tab)
    notice('Reloaded')
    return
  }
  if (client && typeof client.reload === 'function') client.reload()
  else if (tab.url) loadUrl(tab, tab.url)
  else showStart()
}

/* -------------------------------------------------------------------- modal */
function openModal() {
  if (!modalEl) return
  modalEl.hidden = false
  const active = window.UBG && window.UBG.settings ? window.UBG.settings.theme : ''
  themeEl.querySelectorAll('[data-zen-theme]').forEach((button) => {
    button.classList.toggle('is-on', button.getAttribute('data-zen-theme') === active)
  })
}

function closeModal() {
  if (modalEl) modalEl.hidden = true
}

function renderThemes() {
  const themes = (window.UBG && window.UBG.themes) || {}
  themeEl.innerHTML = Object.keys(themes)
    .map((key) => `<button type="button" class="zenl-theme" data-zen-theme="${key}"><i aria-hidden="true"></i>${escapeHtml(themes[key].name)}</button>`)
    .join('')
}

function leaveLayout() {
  closeModal()
  if (window.UBG) window.UBG.setLayout('os')
  if (window.showView) window.showView('v-settings')
  if (location.hash !== '#settings') location.hash = 'settings'
}

/* --------------------------------------------------------------------- bind */
function bind() {
  root.querySelector('#zenl-toggle').addEventListener('click', () => {
    state.open = !state.open
    state.revealed = false
    applySidebar()
  })

  revealEl.addEventListener('click', () => {
    state.open = true
    state.revealed = false
    applySidebar()
  })

  const showFloating = () => {
    window.clearTimeout(hideTimer)
    if (state.open || state.revealed) return
    state.revealed = true
    applySidebar()
  }
  const hideFloating = () => {
    window.clearTimeout(hideTimer)
    if (!state.revealed) return
    hideTimer = window.setTimeout(() => {
      state.revealed = false
      applySidebar()
    }, HIDE_DELAY)
  }

  edgeEl.addEventListener('mouseenter', showFloating)
  const column = root.querySelector('.zenl-col')
  column.addEventListener('mouseenter', showFloating)
  column.addEventListener('mouseleave', hideFloating)

  root.querySelector('#zenl-back').addEventListener('click', () => step(-1))
  root.querySelector('#zenl-forward').addEventListener('click', () => step(1))
  root.querySelector('#zenl-reload').addEventListener('click', () => reload())

  root.querySelector('#zenl-addr-form').addEventListener('submit', (event) => {
    event.preventDefault()
    navigate(addressInput.value)
    addressInput.blur()
  })

  root.querySelector('#zenl-start-form').addEventListener('submit', (event) => {
    event.preventDefault()
    navigate(root.querySelector('#zenl-start-input').value)
    root.querySelector('#zenl-start-input').value = ''
  })

  root.querySelector('#zenl-engines').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-engine]')
    if (chip) setEngine(chip.getAttribute('data-engine'))
  })

  // Engine icons fall back to a dot; the label carries the meaning either way.
  root.querySelector('#zenl-engines').addEventListener(
    'error',
    (event) => {
      if (event.target instanceof HTMLImageElement && event.target.classList.contains('zenl-sengine-fav')) event.target.hidden = true
    },
    true,
  )

  root.querySelector('.zenl-essentials').addEventListener('click', (event) => {
    const button = event.target.closest('[data-essential]')
    if (button) openTab(button.getAttribute('data-essential'))
  })

  // Essentials carry real favicons, with a second icon service and then the
  // painted monogram as fallbacks.
  root.querySelector('.zenl-essentials').addEventListener(
    'error',
    (event) => {
      const img = event.target
      if (!(img instanceof HTMLImageElement) || !img.classList.contains('zenl-essential-fav')) return
      if (img.dataset.fallback !== '1') {
        img.dataset.fallback = '1'
        img.src = FALLBACK_ICON_URL + encodeURIComponent(img.dataset.host || '')
        return
      }
      img.hidden = true
      const mark = img.nextElementSibling
      if (mark) mark.hidden = false
    },
    true,
  )

  root.querySelector('#zenl-pages').addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]')
    if (button) openPage(button.getAttribute('data-page'))
  })

  // Favicon images fire `error` without bubbling; capture it and swap in the
  // monogram, trying a second icon service first.
  const onFaviconError = (event) => {
    const img = event.target
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('zenl-tab-fav')) return
    if (img.dataset.fallback !== '1') {
      img.dataset.fallback = '1'
      img.src = FALLBACK_ICON_URL + encodeURIComponent(img.dataset.host || '')
      return
    }
    img.hidden = true
    const mark = img.nextElementSibling
    if (mark) mark.hidden = false
  }
  tabsEl.addEventListener('error', onFaviconError, true)
  stripEl.addEventListener('error', onFaviconError, true)
  // The relay's error page can replace the document after the load event, so
  // check once the page settles and again shortly after.
  frame.addEventListener('load', () => {
    window.setTimeout(() => onFrameLoad(false), 250)
    window.setTimeout(() => onFrameLoad(false), 1600)
    window.setTimeout(() => onFrameLoad(true), 6000)
  })

  const onTabsClick = (event) => {
    const close = event.target.closest('[data-tab-close]')
    if (close) {
      event.stopPropagation()
      closeTab(close.getAttribute('data-tab-close'))
      return
    }
    const tab = event.target.closest('[data-tab-id]')
    if (tab) selectTab(tab.getAttribute('data-tab-id'))
  }
  tabsEl.addEventListener('click', onTabsClick)
  stripEl.addEventListener('click', onTabsClick)
  root.querySelector('#zenl-strip-new').addEventListener('click', () => openTab(''))

  siteChipEl.addEventListener('click', () => {
    const tab = currentTab()
    if (!tab) return
    if (tab.kind === 'page') {
      notice(`${tab.title} is built into Abyss`)
      return
    }
    if (!tab.url) {
      addressInput.focus()
      return
    }
    window.open(tab.url, '_blank', 'noopener')
  })
  siteChipEl.addEventListener(
    'error',
    (event) => {
      if (event.target === chipImg) chipImg.hidden = true
    },
    true,
  )

  switcherEl.addEventListener('click', (event) => {
    const workspace = event.target.closest('[data-workspace-id]')
    if (workspace) {
      selectWorkspace(workspace.getAttribute('data-workspace-id'))
      return
    }
    if (event.target.closest('#zenl-gear')) openModal()
  })

  root.querySelector('#zenl-modal-close').addEventListener('click', closeModal)
  root.querySelector('#zenl-exit').addEventListener('click', leaveLayout)
  modalEl.addEventListener('mousedown', (event) => {
    if (event.target === modalEl) closeModal()
  })

  themeEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-zen-theme]')
    if (!button) return
    const key = button.getAttribute('data-zen-theme')
    if (window.UBG) window.UBG.setSiteTheme(key)
    themeEl.querySelectorAll('[data-zen-theme]').forEach((other) => {
      other.classList.toggle('is-on', other === button)
    })
  })

  window.addEventListener('keydown', (event) => {
    if (document.body.getAttribute('data-layout') !== 'zen') return
    const mod = event.ctrlKey || event.metaKey
    if (event.key === 'Escape' && modalEl && !modalEl.hidden) {
      closeModal()
      return
    }
    if (!mod || event.altKey) return
    const key = event.key.toLowerCase()
    if (key === 'b' || key === 's') {
      event.preventDefault()
      state.open = !state.open
      state.revealed = false
      applySidebar()
      return
    }
    if (key === 't') {
      event.preventDefault()
      openTab('')
      return
    }
    if (key === 'w') {
      const tab = currentTab()
      if (tab) {
        event.preventDefault()
        closeTab(tab.id)
      }
    }
  })
}

/* -------------------------------------------------------------------- mount */
/** The site's thundercloud wallpaper is a looping <video>; stop decoding it. */
function stopWallpaper() {
  const video = document.querySelector('video.app-bg-video')
  if (!video || video.paused) return
  video.dataset.zenPaused = '1'
  video.pause()
}

function resumeWallpaper() {
  const video = document.querySelector('video.app-bg-video')
  if (!video) return
  delete video.dataset.zenPaused
  // Zen hid the video before it could autoplay, so restart it either way.
  if (!video.paused) return
  const played = video.play()
  if (played && typeof played.catch === 'function') played.catch(() => {})
}

function mount() {
  stopWallpaper()
  const host = document.getElementById(ROOT_ID)
  if (!host) return
  if (host.getAttribute('data-mounted') === '1') {
    applySidebar()
    return
  }
  host.setAttribute('data-mounted', '1')
  host.innerHTML = `<div class="zenl" id="zenl-shell">${TEMPLATE}</div>`

  root = host.querySelector('.zenl')
  frame = root.querySelector('#zenl-frame')
  startPanel = root.querySelector('#zenl-start')
  addressInput = root.querySelector('#zenl-addr')
  tabsEl = root.querySelector('#zenl-tabs')
  stripEl = root.querySelector('#zenl-strip')
  siteChipEl = root.querySelector('#zenl-sitechip')
  chipImg = root.querySelector('#zenl-chip-img')
  chipHost = root.querySelector('#zenl-chip-host')
  switcherEl = root.querySelector('#zenl-switcher')
  pageHostEl = root.querySelector('#zenl-siteview')
  themeEl = root.querySelector('#zenl-themes')
  noticeEl = root.querySelector('#zenl-toast')
  edgeEl = root.querySelector('#zenl-edge')
  revealEl = root.querySelector('#zenl-reveal')
  modalEl = root.querySelector('#zenl-modal')

  bind()
  renderThemes()
  renderEngines()
  renderTabs()
  renderSwitcher()
  applySidebar()

  const view = document.getElementById('v-zen')
  const tab = currentTab()
  loadedTabId = tab ? tab.id : null
  updateAddressBar()
  // The shell can mount while the layout is not selected; only load a page
  // once the layout is actually on screen.
  if (document.body.getAttribute('data-layout') === 'zen') {
    if (view) view.hidden = false
    activateTab(tab)
  } else {
    showStart()
  }
}

window.AbyssZen = {
  mount,
  navigate,
  openTab,
  openPage,
}

window.addEventListener('ubglayout', (event) => {
  if (event.detail !== 'zen') {
    resumeWallpaper()
    return
  }
  stopWallpaper()
  const view = document.getElementById('v-zen')
  if (view) view.hidden = false
  mount()
  const tab = currentTab()
  // Returning to the layout: the active tab keeps its state.
  if (tab && tab.kind === 'page') showPage(tab)
  else if (tab && tab.url && client && loadedTabId === tab.id) showFrame()
})

if (document.body.getAttribute('data-layout') === 'zen') mount()
