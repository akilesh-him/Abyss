# Browser machines — v86, JSLinux, Ubuntu and WebVM

The site's **VMs** page (`#vms`, `section#v-vms`) opens with a *Browser machines*
card: four virtual machines that run entirely client-side — no account, no API
key, no server component. Nothing the guest does leaves the browser.

The card is built by `vm/vm-hub.mjs` (`mountBrowserVMs`) and styled by
`vm/vm-hub.css`, both of which use the site's own tokens and controls
(`.card`, `.chips/.chip`, `.btn`, `--panel`, `--accent`, `--r2`), so it matches
the launcher, settings and every other page instead of looking like a separate
product.

| Machine | Engine | Where it comes from | First byte of work |
| --- | --- | --- | --- |
| **v86** | [v86](https://github.com/copy/v86) (x86 in WebAssembly) | self-hosted `vm/linux.iso`, 5.4 MiB Buildroot image | when you press **Start v86** |
| **JSLinux** | [Fabrice Bellard's JSLinux](https://bellard.org/jslinux/) | framed from `bellard.org`, no download of ours | when its chip is selected |
| **Ubuntu** | [TinyEMU](https://bellard.org/tinyemu/) (RISC-V in WebAssembly) | self-hosted `vm/ubuntu.html` plus `vm/ubuntu/*.xz`, a 23 MiB image | when you press **Boot Ubuntu** |
| **WebVM** | [CheerpX](https://webvm.io/) | framed from `webvm.io`; the Debian disk stays on their CDN | when you press **Launch WebVM** |

## Configuration

Everything host/size-related lives in the exported `VM_CONFIG` object at the top
of `vm/vm-hub.mjs`:

```js
export const VM_CONFIG = {
  v86:     { script, wasm, bios, vgabios, images, memoryMB, vgaMemoryMB, bootTimeoutMs },
  jslinux: { remote, local, link, fallbackAfterMs },
  ubuntu:  { src, link },
  webvm:   { src, link },
};
```

- `images` is an ordered list: the first URL that answers wins, and if it is
  missing the loader probes `<url>.part1 … .part64` and concatenates them — the
  same scheme `tools/build.mjs` uses for assets over 15 MiB.
- `jslinux.local` wins over `jslinux.remote` when set, e.g.
  `"/vm/jslinux/vm.html?url=/vm/jslinux/buildroot-x86.cfg&mem=128"`.

## Lifecycle rules (why the page never bogs down)

1. **Nothing starts on page open.** v86 emulates the CPU on the main thread in
   this build, so it boots only when the visitor presses **Start v86**; the
   iframes only get a `src` when their chip is selected (Ubuntu and WebVM only
   after their buttons). Visiting the VMs page therefore costs no download and
   no CPU.
2. **One machine at a time.** Switching chips calls `emulator.stop()` on v86 and
   removes the `src` of the outgoing iframe, which unloads the remote emulator.
   Coming back resumes v86 instead of rebooting, unless the user paused it
   deliberately.
3. **Leaving the page = suspended.** A `slipstreamnavigate` to any other view
   stops v86 and blanks the iframe; `visibilitychange` does the same when the tab
   is hidden. Returning resumes v86 and reconnects JSLinux; WebVM shows its launch
   card again, because restarting it means re-downloading its disk.
4. **Toolbar:** Fullscreen, Reset/Reboot, Pause/Resume, Unload VM, plus live
   badges for state, host FPS, JS heap and measured boot time.

## Asset sizes — the 25 MiB rule

`npm run check:vm` prints every self-hosted asset with its byte count and fails
if a deployed file exceeds 26,214,400 bytes (Cloudflare Pages' per-file limit).

| File | Size | Role |
| --- | --- | --- |
| `vm/libv86.js` | 0.34 MiB | emulator runtime |
| `vm/v86.wasm` | 1.91 MiB | CPU core |
| `vm/seabios.bin` | 0.13 MiB | system BIOS |
| `vm/vgabios.bin` | 0.03 MiB | VGA BIOS |
| `vm/linux.iso` | 5.40 MiB | guest image (boots to a `/root%` shell in ~5 s) |
| `vm/ubuntu.html` | 0.58 MiB | TinyEMU loader, console UI |
| `vm/ubuntu/rootfs.xz` | 23.03 MiB | Ubuntu 22.04 RISC-V rootfs (320 MiB uncompressed) |
| `vm/ubuntu/kernel.xz` | 1.76 MiB | Linux 6.1 riscv64 kernel |
| `vm/ubuntu/bbl.xz` | 0.02 MiB | RISC-V boot loader |
| `vm/dsl.iso` | 50.65 MiB | legacy DSL desktop, **not** used here |

`vm/dsl.iso` is the one file over the limit. It is a source-only asset that
`tools/build.mjs` splits into `dist/vm/dsl.iso.part1…4` (≤15 MiB each), so the
deployment never ships a file that large; the checker reports it as *split at
build* and validates the parts instead. The v86 tab adds ~7.8 MiB of assets in
total; Ubuntu adds ~24.8 MiB, and JSLinux and WebVM add nothing.

JSLinux and WebVM contribute **zero** bytes of ours: both are framed from their
own origins, which is also why the page deliberately does **not** set
`Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` (that would break
both iframes).

## Measured on this machine

Chromium 1280×820, local server, 2026-11-24 — headless numbers in brackets:

| Metric | Value |
| --- | --- |
| v86 shell prompt (5.4 MiB image, warm cache) | 5.3 s [7–9 s headless] |
| Host frame rate while v86 runs | 60 fps [16–31 fps headless] |
| Host JS heap | 16–20 MiB |
| JSLinux shell prompt | ~10 s (their page + their boot) |
| Ubuntu console prompt (23 MiB image, warm cache) | 6–9 s |
| WebVM terminal | ~12 s |

The 3-second boot target is **not** met for the guest kernel: this `libv86.js`
build has no `SharedArrayBuffer` support, so the CPU runs on the main thread and
the emulator itself needs ~4 s of guest time to reach the shell. The card,
progress bar and download feedback are immediate and the host stays at 60 fps.
Options if 3 s is a hard requirement: a pre-booted/pre-snapshotted image, or a
v86 build with a worker + shared memory plus the COOP/COEP headers — which would
then break the two framed machines and force them onto a separate page.

## Deploy checklist

- `vm/vm-hub.mjs` and `vm/vm-hub.css` are part of the normal asset tree, so
  `tools/build.mjs` copies them with everything else; no extra page is deployed.
- `npm run check:vm` must exit 0 before deploying.
- JSLinux embeds because `bellard.org` sends no `X-Frame-Options`. If that ever
  changes, the card shows an "open in a new tab" note and `VM_CONFIG.jslinux.local`
  takes over.
- Ubuntu's rootfs, kernel and boot loader live in `vm/ubuntu/` as xz streams,
  each under the 25 MiB limit; `vm/ubuntu.html` fetches them at boot.
- WebVM's disk is served by `webvm.io`; nothing of it is mirrored here, so the
  25 MiB rule does not apply to it.
