'use client'

import { Moon, Sun } from 'lucide-react'
import { useEffect } from 'react'

export default function ThemeSwitch() {
  useEffect(() => {
    const preference = matchMedia('(prefers-color-scheme: dark)')
    function sync() {
      let saved
      try { saved = localStorage.getItem('lm-theme') } catch { return }
      document.documentElement.dataset.theme = saved === 'light' || saved === 'dark'
        ? saved : preference.matches ? 'dark' : 'light'
    }
    window.addEventListener('storage', sync)
    preference.addEventListener('change', sync)
    return () => {
      window.removeEventListener('storage', sync)
      preference.removeEventListener('change', sync)
    }
  }, [])

  function toggle() {
    const root = document.documentElement
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
    root.dataset.theme = next
    try { localStorage.setItem('lm-theme', next) } catch { /* Keep the current tab usable. */ }
  }

  return <button type="button" className="theme-switch" onClick={toggle}>
    <span className="choose-light"><Sun size={19} /><span className="sr-only">Switch to light theme</span></span>
    <span className="choose-dark"><Moon size={18} /><span className="sr-only">Switch to dark theme</span></span>
  </button>
}
