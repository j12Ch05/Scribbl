import { useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api'

/** Shared form behaviour: one submit at a time, errors as codes (never raw server text). */
export function useSubmit(action: (data: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    try {
      await action(data)
    } catch (err) {
      setError(err instanceof ApiError ? err.code : 'UNKNOWN')
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, onSubmit }
}

export const text = (data: FormData, name: string) => String(data.get(name) ?? '')