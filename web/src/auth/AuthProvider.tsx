import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, setSessionLostHandler } from '../lib/api'
import { applySettings, loadSettings, resetAppearance } from '../settings/settings'
import { AuthContext, type Status, type User } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [user, setUser] = useState<User | null>(null)

  const signedIn = useCallback((u: User) => {
    setUser(u)
    setStatus('in')
    // A settings failure must never block sign-in.
    loadSettings().then(applySettings).catch(() => {})
  }, [])

    const reload = useCallback(
    () =>
      api<User>('/auth/me').then(signedIn, (e: unknown) => {
        if (e instanceof ApiError && e.status === 401) {
          setStatus((s) => (s === 'elsewhere' ? s : 'out'))
        } else setStatus('error')
      }),
    [signedIn],
  )

  useEffect(() => {
    setSessionLostHandler((reason) => {
      setUser(null)
      resetAppearance()
      setStatus(reason === 'SIGNED_OUT_ELSEWHERE' ? 'elsewhere' : 'out')
    })
    void reload()
  }, [reload])

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    setUser(null)
    resetAppearance()
    setStatus('out')
  }, [])

  return <AuthContext value={{ status, user, signedIn, signOut, reload }}>{children}</AuthContext>
}