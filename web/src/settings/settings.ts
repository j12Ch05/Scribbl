import { setLanguage } from '../i18n/'
import { api } from '../lib/api'
import { savedDark } from '../lib/theme'

export type Settings = {
  themeTypeId: number
  languageTypeId: number
  font: string
  accentColor: string
  time24h: boolean
  dateFormat: 'DMY' | 'MDY' | 'YMD'
  monthNumeric: boolean
  weekStart: number
  timezone: string
  highContrast: boolean
  largeText: boolean
  reducedMotion: boolean
}

export const loadSettings = () => api<Settings>('/users/me/settings')
export const saveSettings = (body: Settings) =>
  api<Settings>('/users/me/settings', { method: 'PATCH', body })

const LANG: Record<number, 'en' | 'fr' | 'ar'> = { 1: 'en', 2: 'fr', 3: 'ar' }

export function applySettings(s: Settings) {
  const root = document.documentElement
  root.dataset.theme = s.themeTypeId === 2 ? 'dark' : 'light'
  root.dataset.contrast = s.highContrast ? 'high' : 'normal'
  root.dataset.text = s.largeText ? 'large' : 'normal'
  root.dataset.motion = s.reducedMotion ? 'reduced' : 'normal'
  root.dataset.font = s.font
  root.style.setProperty('--accent', s.accentColor)
  setLanguage(LANG[s.languageTypeId] ?? 'en')
}

export function resetAppearance() {
  const root = document.documentElement
  for (const k of ['theme', 'contrast', 'text', 'motion', 'font']) delete root.dataset[k]
  root.style.removeProperty('--accent')
  root.dataset.theme = savedDark() ? 'dark' : 'light'
}