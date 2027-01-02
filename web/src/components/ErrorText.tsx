import { useTranslation } from 'react-i18next'

export function ErrorText({ code }: { code: string | null }) {
  const { t } = useTranslation()
  if (!code) return null
  return (
    <p role="alert" className="rounded-lg border border-[#e5c5ba] bg-[#fbede8] p-3 text-sm text-[#7c3726] dark:border-[#805449] dark:bg-[#442c26] dark:text-[#ffd0c2]">
      {t(`errors.${code}`, { defaultValue: t('errors.UNKNOWN') })}
    </p>
  )
}