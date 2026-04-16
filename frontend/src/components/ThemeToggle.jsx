import { useEffect, useState } from 'react'
import { Sun, Moon } from 'lucide-react'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    const stored = localStorage.getItem('theme')
    if (stored) return stored === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  return (
    <button
      onClick={() => setDark(d => !d)}
      className="w-8 h-8 flex items-center justify-center rounded-full
                 bg-ios-gray6 dark:bg-surface-card-dark2
                 text-ios-gray active:opacity-60 transition-opacity"
      aria-label="Toggle theme"
    >
      {dark ? <Sun size={16} className="text-ios-orange" /> : <Moon size={16} className="text-ios-blue" />}
    </button>
  )
}
