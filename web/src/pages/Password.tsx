import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Card } from '../components/Card'
import { ErrorText } from '../components/ErrorText'
import { Field } from '../components/Field'
import { Icon } from '../components/Icon'
import { PasswordRules } from '../components/PasswordRules'
import { primary, textLink } from '../components/styles'
import { text, useSubmit } from '../components/useSubmit'
import { api, ApiError } from '../lib/api'
import { forgotBody, resetBody } from '../lib/payloads'
import { recaptchaHeaders } from '../lib/recaptcha'
import { PASSWORD_RE } from '../lib/validation'

type State = { email?: string; code?: string } | null

export function ForgotPassword() {
  const { t } = useTranslation('auth')
  const navigate = useNavigate()
  const { busy, error, onSubmit } = useSubmit(async (data) => {
    const email = text(data, 'email')
    await api('/auth/forgot-password', {
      method: 'POST',
      headers: await recaptchaHeaders('forgot_password'),
      body: forgotBody(email),
    })
    navigate('/check-email', { state: { email, mode: 'reset' } })
  })
  return (
    <Card title={t('forgotTitle')} copy={t('forgotCopy')} icon="lock">
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field name="email" type="email" label={t('email')} required autoComplete="email" />
        <ErrorText code={error} />
        <button className={`${primary} w-full`} disabled={busy}>{t('requestCode')} <Icon name="arrow" size={17} /></button>
        <Link to="/sign-in" className={`${textLink} w-full`}>{t('backSignIn')}</Link>
      </form>
    </Card>
  )
}

/** The API has no "check code" call, so this step only collects email and code. */
export function ResetCode() {
  const { t } = useTranslation('auth')
  const navigate = useNavigate()
  const state = useLocation().state as State
  const { onSubmit } = useSubmit(async (data) => {
    navigate('/reset-password', { state: { email: text(data, 'email'), code: text(data, 'code') } })
  })
  return (
    <Card title={t('codeTitle')} copy={t('codeCopy')} icon="mail">
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field name="email" type="email" label={t('email')} defaultValue={state?.email} required autoComplete="email" />
        <Field name="code" label={t('code')} required maxLength={20} autoComplete="one-time-code" />
        <button className={`${primary} w-full`}>{t('continue')} <Icon name="arrow" size={17} /></button>
        <Link className={`${textLink} w-full`} to="/forgot-password">{t('another')}</Link>
      </form>
    </Card>
  )
}

export function ResetPassword() {
  const { t } = useTranslation('auth')
  const navigate = useNavigate()
  const state = useLocation().state as State
  const [password, setPassword] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (data) => {
    setMismatch(false)
    if (!PASSWORD_RE.test(password)) throw new ApiError(400, 'PASSWORD_TOO_WEAK')
    if (text(data, 'confirm') !== password) {
      setMismatch(true)
      return
    }
    await api('/auth/reset-password', {
      method: 'POST',
      body: resetBody(state!.email!, state!.code!, password),
    })
    navigate('/sign-in', { state: { passwordChanged: true } })
  })

  if (!state?.email || !state.code) return <Navigate to="/reset-code" replace />

  return (
    <Card title={t('resetTitle')} copy={t('resetCopy')} icon="lock">
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field name="password" type="password" label={t('newPassword')} value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={128} autoComplete="new-password" />
        <PasswordRules value={password} />
        <Field name="confirm" type="password" label={t('confirm')} required maxLength={128} autoComplete="new-password" />
        {mismatch && <p role="alert">{t('mismatch')}</p>}
        <ErrorText code={error} />
        <button className={`${primary} w-full`} disabled={busy}>{t('resetButton')} <Icon name="arrow" size={17} /></button>
        <Link className={`${textLink} w-full`} to="/reset-code" state={{ email: state.email }}>{t('changeCode')}</Link>
        <Link className={`${textLink} w-full`} to="/forgot-password">{t('another')}</Link>
      </form>
    </Card>
  )
} 