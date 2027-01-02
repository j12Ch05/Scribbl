import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { textLink } from './styles'

type Props = { title: string; copy: string; icon: IconName; wide?: boolean; children: ReactNode }

export function Card({ title, copy, icon, wide, children }: Props) {
  const { t } = useTranslation('auth')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${title} | Scribbl`
    heading.current?.focus()
  }, [title])
  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-5 py-9 sm:px-9 sm:py-13">
      <section aria-labelledby="screen-title" className={`mx-auto rounded-[24px] border border-line bg-[#fffefa] p-5 shadow-[0_12px_42px_#33442a0d] sm:p-8 dark:bg-[#22291f] ${wide ? 'max-w-[610px]' : 'max-w-[470px]'}`}>
        <Link to="/" className={`${textLink} mb-3`}>
          <Icon name="back" size={17} /> {t('back')}
        </Link>
        <div className="mb-4 grid size-12 place-items-center rounded-xl bg-[#e8eddf] text-olive dark:bg-[#323f2d]">
          <Icon name={icon} size={23} />
        </div>
        <h1 id="screen-title" ref={heading} tabIndex={-1} className="font-display text-[clamp(2rem,5vw,2.75rem)] leading-tight font-semibold tracking-tight">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-muted">{copy}</p>
        <div className="mt-6 space-y-4">{children}</div>
      </section>
    </main>
  )
}