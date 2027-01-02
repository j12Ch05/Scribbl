export type RecaptchaAction = 'signup' | 'login' | 'forgot_password'

type Enterprise = {
  ready: (cb: () => void) => void
  execute: (key: string, opts: { action: RecaptchaAction }) => Promise<string>
}

/** A fresh single-use token per submit. Returns no header if Google did not load. */
export async function recaptchaHeaders(action: RecaptchaAction): Promise<Record<string, string>> {
  const key = import.meta.env.VITE_RECAPTCHA_SITE_KEY
  const g = (window as { grecaptcha?: { enterprise?: Enterprise } }).grecaptcha?.enterprise
  if (!key || !g) return {} // local dev (RECAPTCHA_MODE=off); in production the API answers 403
  try {
    await new Promise<void>((done) => g.ready(done))
    return { 'x-recaptcha-token': await g.execute(key, { action }) }
  } catch {
    return {}
  }
}