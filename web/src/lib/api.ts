export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

export type SessionLost = 'UNAUTHENTICATED' | 'SIGNED_OUT_ELSEWHERE'
let onLost: (reason: SessionLost) => void = () => {}
export const setSessionLostHandler = (fn: (reason: SessionLost) => void) => {
  onLost = fn
}

let refreshing: Promise<boolean> | null = null
/** Every request that fails at the same moment shares one refresh call. */
function refresh(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST' })
    .then((r) => r.ok)
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

type Options = { method?: string; body?: unknown; headers?: Record<string, string> }

/** These answer 401 for their own reasons, so never refresh for them. */
const NO_REFRESH = ['/auth/login', '/auth/signup', '/auth/refresh', '/auth/logout']

async function errorCode(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { code?: unknown; message?: unknown } | null
  if (typeof body?.code === 'string') return body.code
  if (JSON.stringify(body?.message ?? '').includes('PASSWORD_TOO_WEAK')) return 'PASSWORD_TOO_WEAK'
  return res.status === 429 ? 'TOO_MANY_REQUESTS' : 'UNKNOWN'
}

export async function api<T = void>(path: string, opts: Options = {}, retried = false): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })

  if (res.ok) {
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  const code = await errorCode(res)
  if (res.status === 401 && !NO_REFRESH.includes(path)) {
    if (code === 'SIGNED_OUT_ELSEWHERE') onLost('SIGNED_OUT_ELSEWHERE')
    else if (!retried && (await refresh())) return api<T>(path, opts, true)
    else onLost('UNAUTHENTICATED')
  }
  throw new ApiError(res.status, code)
}