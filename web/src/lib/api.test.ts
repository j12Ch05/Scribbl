import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, setSessionLostHandler } from './api'

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status })

function fakeFetch(handler: (url: string, n: number) => Response) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    return handler(url, calls.filter((u) => u === url).length)
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  setSessionLostHandler(() => {})
})

describe('api', () => {
  it('refreshes once for parallel 401s and retries each request', async () => {
    const calls = fakeFetch((url, n) => {
      if (url.endsWith('/refresh')) return json(204)
      return n <= 2 ? json(401, { code: 'UNAUTHENTICATED' }) : json(200, { ok: true })
    })
    const all = await Promise.all([api('/auth/me'), api('/auth/me')])
    expect(all).toEqual([{ ok: true }, { ok: true }])
    expect(calls.filter((u) => u.endsWith('/refresh'))).toHaveLength(1)
  })

  it('gives up after one refresh and never loops', async () => {
    const lost = vi.fn()
    setSessionLostHandler(lost)
    const calls = fakeFetch((url) =>
      url.endsWith('/refresh') ? json(204) : json(401, { code: 'UNAUTHENTICATED' }),
    )
    await expect(api('/auth/me')).rejects.toMatchObject({ status: 401 })
    expect(calls).toHaveLength(3)
    expect(lost).toHaveBeenCalledWith('UNAUTHENTICATED')
  })

  it('does not refresh when signed out elsewhere', async () => {
    const lost = vi.fn()
    setSessionLostHandler(lost)
    const calls = fakeFetch(() => json(401, { code: 'SIGNED_OUT_ELSEWHERE' }))
    await expect(api('/auth/me')).rejects.toMatchObject({ code: 'SIGNED_OUT_ELSEWHERE' })
    expect(calls).toHaveLength(1)
    expect(lost).toHaveBeenCalledWith('SIGNED_OUT_ELSEWHERE')
  })

  it('does not refresh for a failed sign-in', async () => {
    const calls = fakeFetch(() => json(401, { code: 'INVALID_CREDENTIALS' }))
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    })
    expect(calls).toHaveLength(1)
  })

  it('accepts an empty 204 and maps a bare 429', async () => {
    fakeFetch((url) => (url.endsWith('/logout') ? json(204) : json(429, { message: 'x' })))
    await expect(api('/auth/logout', { method: 'POST' })).resolves.toBeUndefined()
    await expect(api('/x')).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
  })
})