import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from './context'

const EVERY_MS = 15_000

/** Asks the API whether this session is still alive. api.ts handles the 401. */
export function useSessionWatch() {
  const { status } = useAuth()
  const { pathname } = useLocation()

  useEffect(() => {
    if (status !== 'in') return
    const check = () => {
      if (document.visibilityState !== 'visible') return
      api('/auth/me').catch(() => {}) // a network error must not sign anyone out
    }
    check() // runs on every page change
    const timer = window.setInterval(check, EVERY_MS)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [status, pathname])
}