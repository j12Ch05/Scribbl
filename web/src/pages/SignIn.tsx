import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { useAuth, type User } from '../auth/context'
import { Card } from '../components/Card'
import { ErrorText } from '../components/ErrorText'
import { Field } from '../components/Field'
import { Icon } from '../components/Icon'
import { notice, primary, textLink } from '../components/styles'
import { useSubmit } from '../components/useSubmit'
import { api } from '../lib/api'
import { loginBody } from '../lib/payloads'
import { recaptchaHeaders } from '../lib/recaptcha'

export function SignIn() {
  const { t } = useTranslation('auth')
  const { signedIn } = useAuth()
  const passwordChanged = (useLocation().state as { passwordChanged?: boolean } | null)?.passwordChanged
  const { busy, error, onSubmit } = useSubmit(async (data) => {
    const user = await api<User>('/auth/login', {
      method: 'POST',
      headers: await recaptchaHeaders('login'),
      body: loginBody(data),
    })
    signedIn(user) // GuestOnly then redirects to /settings
  })

  return (
    <Card title={t('welcome')} copy={t('welcomeCopy')} icon="lock">
      {passwordChanged && <p role="status" className={notice}>{t('changed')}</p>}
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field name="email" type="email" label={t('email')} required autoComplete="username" />
        <Field name="password" type="password" label={t('password')} required maxLength={128} autoComplete="current-password" />
        <div className="flex justify-end"><Link to="/forgot-password" className={textLink}>{t('forgot')}</Link></div>
        <ErrorText code={error} />
        <button className={`${primary} w-full`} disabled={busy}>{t('signIn')} <Icon name="arrow" size={17} /></button>
        <p className="text-center text-sm text-muted">{t('newHere')} <Link className={textLink} to="/sign-up">{t('createLink')}</Link></p>
      </form>
    </Card>
  )
}