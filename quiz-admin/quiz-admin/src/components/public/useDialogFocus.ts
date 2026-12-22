import { useEffect, useRef } from 'react'

export function useDialogFocus(open: boolean, close: () => void) {
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (!open || !node) return
    const previous = document.activeElement
    const selector = 'button:enabled, a[href], input:enabled:not([type=hidden]), select:enabled, textarea:enabled'
    node.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') close()
      if (event.key !== 'Tab' || !node) return
      const targets = Array.from(node.querySelectorAll<HTMLElement>(selector)).filter(el => el.offsetWidth)
      const first = targets[0]
      const last = targets[targets.length - 1]
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const target = event.shiftKey ? last : first
        target?.focus()
      }
    }
    node.addEventListener('keydown', onKey)
    return () => {
      node.removeEventListener('keydown', onKey)
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [open, close])
  return dialog
}
