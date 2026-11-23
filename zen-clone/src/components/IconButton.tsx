import type { ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label' | 'title'> & {
  icon: LucideIcon
  label: string
  iconSize?: number
  active?: boolean
}

export function IconButton({
  icon: Icon,
  label,
  iconSize = 15,
  active = false,
  className = '',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors duration-150 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-inherit ${
        active ? 'bg-white/10 text-white' : 'text-white/60'
      } ${className}`}
      {...rest}
    >
      <Icon size={iconSize} strokeWidth={1.75} />
    </button>
  )
}
