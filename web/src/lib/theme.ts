const KEY = 'scribbl-theme' // a display choice only, never tokens or personal data

export function savedDark(): boolean {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved === 'dark'
  } catch {
    // storage disabled
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function setDark(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  try {
    localStorage.setItem(KEY, dark ? 'dark' : 'light')
  } catch {
    // applies until reload
  }
}