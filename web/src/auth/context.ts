import { createContext, useContext } from 'react'

export type User = { handle: string; emailVerified: boolean }
export type Status = 'loading' | 'in' | 'out' | 'elsewhere' | 'error'
export type Auth = {
  status: Status
  user: User | null
  signedIn: (user: User) => void
  signOut: () => Promise<void>
  reload: () => Promise<void>
}

export const AuthContext = createContext<Auth | null>(null)

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}