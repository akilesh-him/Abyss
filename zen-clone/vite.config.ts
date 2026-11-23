import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Cross-origin isolation headers.
 *
 * WebAssembly browser engines (Puter's Firefox WASM, v86, CheerpX, ...) need
 * SharedArrayBuffer, which browsers only expose on cross-origin isolated pages.
 * These headers are what make `crossOriginIsolated === true` in the browser.
 *
 * Note: with COEP `require-corp`, every cross-origin subresource — including an
 * <iframe> to a third-party engine — must send `Cross-Origin-Resource-Policy:
 * cross-origin` (or be served with CORS + `crossorigin`). If a particular engine
 * refuses to load, try swapping the value below for `credentialless`.
 */
const crossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'cross-origin',
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5180,
    strictPort: false,
    headers: crossOriginIsolationHeaders,
  },
  preview: {
    port: 5180,
    headers: crossOriginIsolationHeaders,
  },
})
