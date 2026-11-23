# Zen Clone

A web-based browser shell inspired by [Zen Browser](https://zen-browser.app): a dark
glassmorphic outer shell, a collapsible/floating vertical-tab sidebar, workspaces, and an
embedded browser engine in the main viewport.

```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # typecheck + production build
npm run preview  # serve dist/ with the same isolation headers
```

## Cross-origin isolation

`vite.config.ts` sends these headers on both the dev and preview servers:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Cross-Origin-Resource-Policy: cross-origin
```

That combination makes `window.crossOriginIsolated === true`, which is what exposes
`SharedArrayBuffer` to WASM browser engines. Settings → Environment shows the live status.

Because `require-corp` is strict, any cross-origin iframe (such as the default Puter Firefox
WASM engine) must itself be served with `Cross-Origin-Resource-Policy: cross-origin` or CORS.
If an engine refuses to frame, switch the embedder policy to `credentialless` in
`vite.config.ts`. For a production host, send the same headers at the CDN/edge — the config
only covers local dev and `vite preview`.

## Layout

```
src/
  App.tsx                     shell: sidebar column + viewport + compact-mode overlay
  components/
    Sidebar.tsx               toolbar, address bar, essentials, tabs, add-ons, switcher
    BrowserViewport.tsx       iframe stack (all tabs stay mounted)
    WorkspaceSwitcher.tsx     bottom icon bar + settings button
    CustomAddons.tsx          extensible widget slot
    Essentials.tsx            pinned 3-column tile grid
    TabList.tsx               vertical tabs
    SettingsModal.tsx         accent, engine URL, isolation status
    IconButton.tsx
  hooks/
    useBrowserState.ts        workspaces/tabs reducer + iframe navigation helpers
    useSidebar.ts             open/compact-hover state + Ctrl/Cmd+B and Ctrl/Cmd+S
    useSettings.ts            persisted accent + new-tab URL
  lib/
    defaults.ts               starter workspaces, essentials, constants
    url.ts                    address-bar parsing, favicons
    theme.ts                  accent presets, localStorage
```

## Adding your own sidebar tools

`<CustomAddons />` takes a list of add-ons and a context object. Nothing else in the shell
needs to change:

```tsx
// src/lib/my-addons.tsx
import type { SidebarAddon } from '../components/CustomAddons'

export const myAddons: SidebarAddon[] = [
  {
    id: 'clock',
    title: 'Clock',
    render: () => <span>{new Date().toLocaleTimeString()}</span>,
  },
  {
    id: 'mdn',
    title: 'Docs',
    render: (ctx) => (
      <button onClick={() => ctx.openTab('https://developer.mozilla.org')}>Open MDN</button>
    ),
  },
]
```

Then pass it in `App.tsx`:

```tsx
<Sidebar {...sidebarProps} addons={myAddons} expanded={sidebar.open} />
```

The context gives each widget `workspace`, `activeTab`, `navigate(input)`, `openTab(url)` and
`reload()`. Arbitrary JSX can also be dropped in as children of `<CustomAddons />`.

## Notes

- Tabs are per-workspace; switching workspaces swaps the whole tab set.
- Back/Forward are best-effort: the engine iframe is cross-origin, so the shell can only call
  `history.back()`/`forward()` and shows a hint when the browser blocks it.
- Only `http`/`https` URLs are ever handed to an iframe; other schemes are rejected, and
  free text becomes a DuckDuckGo search.
