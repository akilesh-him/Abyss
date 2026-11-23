import { useCallback, useEffect, useRef, useState } from 'react'

const HIDE_DELAY_MS = 140

/**
 * Two-layer sidebar behaviour, like Zen's compact mode:
 *  - `open`      — the sidebar takes layout space (250px). Toggled by button/shortcut.
 *  - `revealed`  — hovered from the left edge while collapsed; floats over the viewport.
 */
export function useSidebar() {
  const [open, setOpen] = useState(true)
  const [revealed, setRevealed] = useState(false)

  const hideTimer = useRef<number | null>(null)
  const openRef = useRef(open)
  openRef.current = open

  const cancelHide = useCallback(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
  }, [])

  const toggle = useCallback(() => {
    cancelHide()
    setOpen((current) => !current)
    setRevealed(false)
  }, [cancelHide])

  const showFloating = useCallback(() => {
    cancelHide()
    if (!openRef.current) setRevealed(true)
  }, [cancelHide])

  const hideFloating = useCallback(() => {
    cancelHide()
    hideTimer.current = window.setTimeout(() => setRevealed(false), HIDE_DELAY_MS)
  }, [cancelHide])

  // Ctrl/Cmd+B and Ctrl/Cmd+S toggle the sidebar. Both are intercepted so the
  // browser's "save page" dialog never opens.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key !== 'b' && key !== 's') return
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggle])

  useEffect(() => {
    if (open) setRevealed(false)
  }, [open])

  useEffect(() => cancelHide, [cancelHide])

  return {
    open,
    revealed,
    visible: open || revealed,
    toggle,
    showFloating,
    hideFloating,
  }
}
