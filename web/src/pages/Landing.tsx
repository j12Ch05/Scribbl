import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { primary, textLink } from '../components/styles'
import { WorkspaceArt } from '../components/WorkspaceArt'

const features: { key: string; icon: IconName; color: string }[] = [
  { key: 'f1', icon: 'note', color: 'bg-[#e8eddd] text-olive dark:bg-[#323f2d]' },
  { key: 'f2', icon: 'calendar', color: 'bg-[#f4e9d2] text-[#6b5028] dark:bg-[#493c25] dark:text-[#efd5a2]' },
  { key: 'f3', icon: 'link', color: 'bg-[#f1e6df] text-[#764b39] dark:bg-[#48342d] dark:text-[#f0c8b9]' },
]

export function Landing() {
  const { t } = useTranslation('auth')
  return (
    <main>
      <section className="mx-auto grid max-w-[1280px] items-center gap-10 px-5 pt-12 pb-14 sm:px-9 sm:pt-15 lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:px-14 lg:pt-17 lg:pb-20">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#dce1d1] bg-[#eef0e6] px-3.5 py-1.5 text-sm font-bold text-olive dark:border-line dark:bg-[#283324]"><Icon name="spark" size={15} /> {t('badge')}</p>
          <h1 className="font-display text-[clamp(2.7rem,6.4vw,5.6rem)] leading-[1.05] font-semibold tracking-[-0.058em]">{t('hero1')}<br />{t('hero2')}<br /><em className="font-medium text-olive">{t('hero3')}</em></h1>
          <p className="mt-6 max-w-[410px] text-base leading-7 text-muted sm:text-lg">{t('intro')}</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/sign-up" className={primary}>{t('start')} <Icon name="arrow" size={17} /></Link>
            <a href="#features" className={textLink}>{t('explore')} <Icon name="down" size={17} /></a>
          </div>
        </div>
        <WorkspaceArt />
      </section>
      <section id="features" className="scroll-mt-5 border-y border-line bg-[#f1f2e9] dark:bg-[#21281e]">
        <div className="mx-auto max-w-[1280px] px-5 py-10 sm:px-9 lg:px-14 lg:py-12">
          <p className="text-sm font-bold tracking-[0.14em] text-olive uppercase">{t('made')}</p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-[40px]">{t('follow')}</h2>
          <div className="mt-7 grid gap-3 md:grid-cols-3">
            {features.map(({ key, icon, color }) => (
              <article key={key} className="rounded-xl border border-line bg-paper p-5">
                <span className={`mb-4 inline-flex size-10 items-center justify-center rounded-lg ${color}`}><Icon name={icon} /></span>
                <h3 className="text-base font-bold">{t(key)}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted">{t(`${key}t`)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}