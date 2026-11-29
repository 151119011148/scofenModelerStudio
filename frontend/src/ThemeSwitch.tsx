import { useState } from 'react'
import { t, useLocale } from './i18n'

type Theme = 'dark' | 'light'
const STORAGE_KEY = 'scofen.modeler.theme'

export function applyStoredTheme() {
  let theme: Theme = 'dark'
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'light') theme = 'light'
  } catch { /* 存储受限时使用默认主题。 */ }
  document.documentElement.dataset.theme = theme
}

export default function ThemeSwitch() {
  useLocale()
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== 'light')
  const toggle = () => {
    const next: Theme = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    setDark(!dark)
    try { localStorage.setItem(STORAGE_KEY, next) } catch { /* 本次会话仍可切换。 */ }
  }
  return <button type="button" className="theme-switch" aria-label={t('深色主题')} aria-pressed={dark}
    title={t(dark ? '切换到浅色主题' : '切换到深色主题')} onClick={toggle}>
    <span aria-hidden="true">{dark ? '☾' : '☀'}</span>
    <span>{t(dark ? '深色' : '浅色')}</span>
  </button>
}
