import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { Card } from '../components/Card'
import { Icon, type IconName } from '../components/Icon'
import { primary, textLink } from '../components/styles'

function Message({ title, copy, icon, to, action }: { title: string; copy: string; icon: IconName; to: string; action: string }) {
  return (
    <Card title={title} copy={copy} icon={icon}>
      <Link className={`${primary} w-full`} to={to}>{action} <Icon name="arrow" size={17} /></Link>
    </Card>
  )
}

export function CheckEmail() {
  const { t } = useTranslation('auth')
  const state = useLocation().state as { email?: string; mode?: 'verify' | 'reset' } | null
  const reset = state?.mode === 'reset'
  return (
    <Card title={t('checkTitle')} copy={t(reset ? 'checkReset' : 'checkVerify')} icon="mail">
      {state?.email && <p className="text-sm font-bold break-all">{state.email}</p>}
      <Link className={`${primary} w-full`} to={reset ? '/reset-code' : '/sign-in'} state={{ email: state?.email }}>
        {t(reset ? 'enterCode' : 'signIn')} <Icon name="arrow" size={17} />
      </Link>
      {reset && <Link className={`${textLink} w-full`} to="/forgot-password">{t('another')}</Link>}
    </Card>
  )
}

export function SignedOutElsewhere() {
  const { t } = useTranslation('auth')
  return <Message title={t('elsewhere')} copy={t('elsewhereCopy')} icon="device" to="/sign-in" action={t('signIn')} />
}

export function Terms() {
  const { t } = useTranslation('auth')
  return <Message title={t('terms')} copy={t('termsCopy')} icon="note" to="/sign-up" action={t('signUp')} />
}

export function ErrorPage() {
  const { t } = useTranslation('auth')
  return <Message title={t('wrong')} copy={t('wrongCopy')} icon="alert" to="/" action={t('back')} />
}