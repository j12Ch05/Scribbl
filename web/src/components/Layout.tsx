import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { savedDark, setDark } from '../lib/theme'
import { Icon } from './Icon'
import { ResendButton } from './ResendButton'
import { primary, textLink } from './styles'
import { useSessionWatch } from '../auth/useSessionWatch'

export function Layout() {
  const { t } = useTranslation('auth')
  const { user, signOut } = useAuth()
  useSessionWatch()
  const [dark, setDarkState] = useState(savedDark)

  function toggle() {
    setDark(!dark)
    setDarkState(!dark)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex min-h-[72px] max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-9 lg:px-14">
          <Link to="/" className="inline-flex min-h-11 items-center gap-2 font-display text-[26px] leading-none font-bold tracking-[-0.055em]">
            <span className="grid size-8 place-items-center rounded-[9px] bg-olive text-white dark:text-[#202a1b]"><Icon name="logo" size={23} /></span>
            scribbl<span className="-ml-1.5 text-olive">.</span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-4">
            {user ? (
              <>
                <Link className={textLink} to="/profile">{t('profile')}</Link>
                <Link className={textLink} to="/settings">{t('settings')}</Link>
                <button type="button" className={textLink} onClick={signOut}>{t('signOut')}</button>
              </>
            ) : (
              <>
                <button type="button" aria-label={t('darkMode')} aria-pressed={dark} onClick={toggle} className="grid size-11 cursor-pointer place-items-center rounded-lg border border-line text-olive">
                  <Icon name={dark ? 'sun' : 'moon'} size={19} />
                </button>
                <Link className={`${textLink} px-2`} to="/sign-in">{t('signIn')}</Link>
                <Link className={primary} to="/sign-up">{t('signUp')}</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      {user && !user.emailVerified && (
        <div className="banner">
          <ResendButton />
        </div>
      )}
      <Outlet />
      <footer className="mt-auto px-5 py-4 text-sm text-muted sm:px-9 lg:px-14">© {new Date().getFullYear()} Scribbl</footer>
    </div>
  )
}