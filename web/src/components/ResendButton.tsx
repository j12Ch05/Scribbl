import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../lib/api'
import { ErrorText } from './ErrorText'
import { textLink } from './styles'

export function ResendButton() {
  const { t } = useTranslation()
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function resend() {
    setSent(false)
    setError(null)
    try {
      await api('/auth/resend-verification', { method: 'POST' })
      setSent(true)
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'UNKNOWN')
    }
  }

  return (
    <>
      <span>{t('banner.text')} </span>
      <button type="button" className={textLink} onClick={resend}>{t('banner.resend')}</button>
      {sent && <span role="status"> {t('banner.sent')}</span>}
      <ErrorText code={error} />
    </>
  )
}