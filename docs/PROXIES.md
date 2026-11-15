# Web Proxy Ecosystem & Frontends

Tardigrade integrates web proxy capabilities, supporting multiple proxy backends (Scramjet v1/v2, Sherpa, Ultraviolet) alongside Epoxy/BareMux transport layers and Wisp WebSockets. The broader ecosystem includes various frontends, desktop environments, and traditional proxies developed by the TitaniumNetwork community and independent projects.

## Overview of Supported Frontends & Ecosystem

- **Holy Unblocker (InvisiProxy LTS)**: One of the longest-running flagship frontends from the TitaniumNetwork community. Newer versions integrate Scramjet, Ultraviolet, and Rammerhead alongside built-in adblocking and tab stealth features.
- **Interstellar & Nebula**: Two of the most widely forked and hosted web proxy frontends. Both provide clean browser-like interfaces, customizable tab cloaks, and built-in app shortcuts.
- **Doge Unblocker & Shuttle**: Feature-rich frontends built primarily around Ultraviolet and Scramjet backends, frequently bundled with unblocked browser games and theme customization.
- **Alu & Terbium**: Lightweight, minimalist frontends designed for fast loading and clean navigation using TitaniumNetwork's backend stack.
- **WebOS & Desktop Environments**: Projects like AnuraOS and Hypertabs simulate a full desktop operating system or multi-tabbed browser inside a single webpage, allowing you to run proxied apps and Linux-style tools simultaneously.
- **Standalone Traditional Proxies**: Tools like CroxyProxy operate independently of the TitaniumNetwork ecosystem, using traditional server-side rendering to unblock video and social media sites.

## Integration in Tardigrade

Tardigrade provides built-in browser engine options (Scramjet v2, Scramjet v1, Sherpa, and Ultraviolet) switchable from the Browser toolbar. Requests are transported over Wisp WebSockets with Epoxy/BareMux fallbacks, allowing full web browsing capabilities directly within the app.
