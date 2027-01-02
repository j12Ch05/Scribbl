import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { Card } from '../components/Card'
import { Icon } from '../components/Icon'
import { ResendButton } from '../components/ResendButton'
import { primary } from '../components/styles'
import { api } from '../lib/api'
import { verifyBody } from '../lib/payloads'

export function VerifyEmail() {
  const { t } = useTranslation('auth')
  const { status, reload } = useAuth()
  const [params] = useSearchParams()
  const [result, setResult] = useState<'idle' | 'busy' | 'done' | 'bad'>('idle')
  const used = useRef(false) // the link works once
  const userId = params.get('uid')
  const token = params.get('token')
  const next = (
    <Link className={`${primary} w-full`} to={status === 'in' ? '/settings' : '/sign-in'}>
      {t(status === 'in' ? 'settings' : 'signIn')} <Icon name="arrow" size={17} />
    </Link>
  )

  async function verify() {
    if (used.current || !userId || !token) return
    used.current = true
    setResult('busy')
    try {
      await api('/auth/verify-email', { method: 'POST', body: verifyBody(userId, token) })
      setResult('done')
      if (status === 'in') await reload()
    } catch {
      setResult('bad')
    }
  }

  if (result === 'done') {
    return <Card title={t('verified')} copy={t('verifiedCopy')} icon="check">{next}</Card>
  }
  if (result === 'bad' || !userId || !token) {
    return (
      <Card title={t('expired')} copy={t('expiredCopy')} icon="mail">
        {status === 'in' ? <ResendButton /> : <p className="text-sm">{t('signInResend')}</p>}
        {next}
      </Card>
    )
  }
  return (
    <Card title={t('verifyTitle')} copy={t('verifyCopy')} icon="mail">
      <button type="button" className={`${primary} w-full`} onClick={verify} disabled={result === 'busy'}>{t('verifyButton')}</button>
    </Card>
  )
}