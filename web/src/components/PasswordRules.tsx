import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'

// Must agree with PASSWORD_RE in sign-up.dto.ts: anything that is not a letter or digit is a symbol.
const rules: [string, (p: string) => boolean][] = [
  ['r1', (p) => p.length >= 8],
  ['r2', (p) => /[A-Z]/.test(p)],
  ['r3', (p) => /[a-z]/.test(p)],
  ['r4', (p) => /\d/.test(p)],
  ['r5', (p) => /[^A-Za-z0-9]/.test(p)],
]

export function PasswordRules({ value }: { value: string }) {
  const { t } = useTranslation('auth')
  return (
    <ul aria-label={t('rulesLabel')} className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
      {rules.map(([key, test]) => (
        <li key={key} className="inline-flex items-center gap-1">
          <span aria-label={test(value) ? t('met') : t('notMet')}>{test(value) ? <Icon name="check" size={15} /> : '○'}</span>
          {t(key)}
        </li>
      ))}
    </ul>
  )
}