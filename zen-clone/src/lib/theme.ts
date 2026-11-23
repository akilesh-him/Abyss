import type { Settings } from '../types'
import { DEFAULT_HOME_URL, STORAGE_KEY } from './defaults'

export type Accent = { id: string; label: string; value: string }

export const ACCENTS: Accent[] = [
  { id: 'zen-blue', label: 'Zen Blue', value: '#0a84ff' },
  { id: 'mauve', label: 'Mauve', value: '#a855f7' },
  { id: 'sage', label: 'Sage', value: '#34c759' },
  { id: 'amber', label: 'Amber', value: '#ff9f0a' },
  { id: 'rose', label: 'Rose', value: '#ff453a' },
  { id: 'graphite', label: 'Graphite', value: '#8e8e93' },
]

export const DEFAULT_SETTINGS: Settings = {
  accent: ACCENTS[0].value,
  homeUrl: DEFAULT_HOME_URL,
}

export function loadSettings(): Settings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return DEFAULT_SETTINGS
    const parsed = JSON.parse(stored) as Partial<Settings>
    return {
      accent: typeof parsed.accent === 'string' ? parsed.accent : DEFAULT_SETTINGS.accent,
      homeUrl: typeof parsed.homeUrl === 'string' && parsed.homeUrl ? parsed.homeUrl : DEFAULT_SETTINGS.homeUrl,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    /* storage unavailable (private mode, quota) — settings stay in memory */
  }
}

/** Applies the accent as a CSS custom property on <html>. */
export function applyAccent(accent: string): void {
  document.documentElement.style.setProperty('--accent', accent)
}
