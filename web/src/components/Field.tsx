import { useId, useState, type InputHTMLAttributes } from 'react'
import { Icon } from './Icon'

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }

export function Field({ label, hint, type = 'text', ...input }: Props) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  return (
    <div className="min-w-0 text-sm font-bold">
      <label htmlFor={id}>{label}</label>
      <span className="relative mt-1.5 block">
        <input id={id} type={password && visible ? 'text' : type} aria-describedby={hint ? `${id}-hint` : undefined} className={`min-h-11 w-full rounded-lg border border-[#cbd0c1] bg-white px-3 text-sm font-normal dark:border-[#78846f] dark:bg-paper ${password ? 'pr-13' : ''}`} {...input} />
        {password && (
          <button type="button" aria-label={label} aria-pressed={visible} onClick={() => setVisible(!visible)} className="absolute inset-y-0 right-0 grid size-11 cursor-pointer place-items-center rounded-lg text-olive">
            <Icon name="eye" size={18} />
          </button>
        )}
      </span>
      {hint && <small id={`${id}-hint`} className="font-normal text-muted">{hint}</small>}
    </div>
  )
}