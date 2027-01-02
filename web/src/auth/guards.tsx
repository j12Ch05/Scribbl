import { useTranslation } from 'react-i18next'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from './context'

export function RequireAuth() {
  const { t } = useTranslation()
  const { status, reload } = useAuth()
  if (status === 'loading') return <p role="status">{t('app.loading')}</p>
  if (status === 'elsewhere') return <Navigate to="/signed-out" replace />
  if (status === 'out') return <Navigate to="/sign-in" replace />
  if (status === 'error') {
    return (
      <>
        <h1>{t('error.title')}</h1>
        <button type="button" onClick={reload}>{t('error.retry')}</button>
      </>
    )
  }
  return <Outlet />
}

export function GuestOnly() {
  const { t } = useTranslation()
  const { status } = useAuth()
  if (status === 'loading') return <p role="status">{t('app.loading')}</p>
  if (status === 'in') return <Navigate to="/settings" replace />
  return <Outlet />
}