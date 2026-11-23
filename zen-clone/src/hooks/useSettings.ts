import { useCallback, useEffect, useState } from 'react'
import type { Settings } from '../types'
import { applyAccent, loadSettings, saveSettings } from '../lib/theme'

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings())

  useEffect(() => {
    applyAccent(settings.accent)
    saveSettings(settings)
  }, [settings])

  const setAccent = useCallback((accent: string) => {
    setSettings((current) => ({ ...current, accent }))
  }, [])

  const setHomeUrl = useCallback((homeUrl: string) => {
    setSettings((current) => ({ ...current, homeUrl }))
  }, [])

  return { settings, setAccent, setHomeUrl }
}
