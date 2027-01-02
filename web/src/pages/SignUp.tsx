import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Card } from '../components/Card'
import { ErrorText } from '../components/ErrorText'
import { Field } from '../components/Field'
import { Icon } from '../components/Icon'
import { PasswordRules } from '../components/PasswordRules'
import { primary, textLink } from '../components/styles'
import { useSubmit } from '../components/useSubmit'
import { api, ApiError } from '../lib/api'
import { signUpBody } from '../lib/payloads'
import { recaptchaHeaders } from '../lib/recaptcha'
import { PASSWORD_RE, PHONE_PATTERN } from '../lib/validation'

export function SignUp() {
  const { t, i18n } = useTranslation('auth')
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const { busy, error, onSubmit } = useSubmit(async (data) => {
    const body = signUpBody(data, i18n.language, Intl.DateTimeFormat().resolvedOptions().timeZone)
    if (!PASSWORD_RE.test(body.password)) throw new ApiError(400, 'PASSWORD_TOO_WEAK')
    await api('/auth/signup', { method: 'POST', headers: await recaptchaHeaders('signup'), body })
    navigate('/check-email', { state: { email: body.email, mode: 'verify' } })
  })

  return (
    <Card title={t('createTitle')} copy={t('createCopy')} icon="note" wide>
      <form className="space-y-4" onSubmit={onSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="firstName" label={t('firstName')} required maxLength={100} autoComplete="given-name" />
          <Field name="lastName" label={t('lastName')} required maxLength={100} autoComplete="family-name" />
          <Field name="email" type="email" label={t('email')} required maxLength={254} autoComplete="email" />
          <Field name="phone" type="tel" label={t('phone')} pattern={PHONE_PATTERN} autoComplete="tel" />
        </div>
        <Field name="address" label={t('address')} maxLength={300} autoComplete="street-address" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="birthDate" type="date" label={t('birthDate')} required max={new Date().toLocaleDateString('sv-SE')} autoComplete="bday" />
          <Field name="handle" label={t('handle')} required maxLength={50} autoComplete="nickname" />
        </div>
        <Field name="password" type="password" label={t('password')} value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={128} autoComplete="new-password" />
        <PasswordRules value={password} />
        <div className="flex items-center gap-2 text-sm">
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" name="tosAccepted" required className="size-4 accent-olive" /> {t('agree')}
          </label>
          <a className={`${textLink} underline`} href="/terms" target="_blank" rel="noreferrer">{t('terms')}</a>
        </div>
        <ErrorText code={error} />
        <button className={`${primary} w-full`} disabled={busy}>{t('createButton')} <Icon name="arrow" size={17} /></button>
        <p className="text-center text-sm text-muted">{t('haveAccount')} <Link className={textLink} to="/sign-in">{t('signIn')}</Link></p>
      </form>
    </Card>
  )
}