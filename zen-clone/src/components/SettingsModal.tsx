import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import type { Settings } from '../types'
import { ACCENTS } from '../lib/theme'

type SettingsModalProps = {
  open: boolean
  settings: Settings
  onClose: () => void
  onAccentChange: (accent: string) => void
  onHomeUrlChange: (url: string) => void
}

export function SettingsModal({ open, settings, onClose, onAccentChange, onHomeUrlChange }: SettingsModalProps) {
  const [draftHome, setDraftHome] = useState(settings.homeUrl)

  useEffect(() => {
    if (open) setDraftHome(settings.homeUrl)
  }, [open, settings.homeUrl])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const isolated = typeof window !== 'undefined' && window.crossOriginIsolated

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="zen-panel zen-panel--floating w-full max-w-md overflow-hidden"
      >
        <header className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <h2 className="text-[13px] font-medium">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="grid h-6 w-6 place-items-center rounded text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X size={14} strokeWidth={2} />
          </button>
        </header>

        <div className="space-y-5 px-4 py-4">
          <section>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">Accent</h3>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((accent) => {
                const selected = accent.value === settings.accent
                return (
                  <button
                    key={accent.id}
                    type="button"
                    onClick={() => onAccentChange(accent.value)}
                    aria-label={accent.label}
                    aria-pressed={selected}
                    title={accent.label}
                    className={`grid h-8 w-8 place-items-center rounded-full ring-offset-2 ring-offset-[#1c1c20] transition-transform hover:scale-105 ${
                      selected ? 'ring-2 ring-white/70' : 'ring-1 ring-white/15'
                    }`}
                    style={{ backgroundColor: accent.value }}
                  >
                    {selected && <Check size={14} strokeWidth={3} className="text-black/70" />}
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <label htmlFor="home-url" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">
              Browser engine / new-tab URL
            </label>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const next = draftHome.trim()
                if (next) onHomeUrlChange(next)
              }}
            >
              <input
                id="home-url"
                value={draftHome}
                onChange={(event) => setDraftHome(event.target.value)}
                onBlur={() => {
                  const next = draftHome.trim()
                  if (next && next !== settings.homeUrl) onHomeUrlChange(next)
                }}
                spellCheck={false}
                placeholder="https://developer.puter.com/labs/firefox-wasm/"
                className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-[12px] text-white/85 outline-none transition-colors focus:border-[var(--accent)]"
              />
            </form>
            <p className="mt-1.5 text-[11px] leading-relaxed text-white/35">
              New tabs open here. The page must allow being embedded in a frame.
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">Environment</h3>
            <div className="flex items-center justify-between text-[12px] text-white/55">
              <span>Cross-origin isolated</span>
              <span className={isolated ? 'text-emerald-400' : 'text-amber-400'}>
                {isolated ? 'yes — SharedArrayBuffer ready' : 'no — check COOP/COEP headers'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[12px] text-white/55">
              <span>Toggle sidebar</span>
              <kbd className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-white/60">
                Ctrl / Cmd + B
              </kbd>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
