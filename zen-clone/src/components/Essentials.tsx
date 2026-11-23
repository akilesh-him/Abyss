import { BookOpen, Code2, Globe, Mail, MessagesSquare, Newspaper, Play } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Essential } from '../types'

const ICONS: Record<string, LucideIcon> = {
  github: Code2,
  youtube: Play,
  reddit: MessagesSquare,
  wikipedia: BookOpen,
  hn: Newspaper,
  mail: Mail,
}

type EssentialsProps = {
  essentials: Essential[]
  onOpen: (url: string) => void
}

/** Pinned quick-access tiles, laid out 3 per row like Zen's essentials grid. */
export function Essentials({ essentials, onOpen }: EssentialsProps) {
  return (
    <section aria-label="Pinned essentials">
      <h2 className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">Essentials</h2>
      <div className="grid grid-cols-3 gap-1.5">
        {essentials.map((essential) => {
          const Icon = ICONS[essential.id] ?? Globe
          return (
            <button
              key={essential.id}
              type="button"
              onClick={() => onOpen(essential.url)}
              title={essential.url}
              className="group flex aspect-square flex-col items-center justify-center gap-1 rounded-[10px] border border-white/[0.06] bg-white/[0.045] transition-colors duration-150 hover:border-white/[0.12] hover:bg-white/[0.1] active:scale-[0.97]"
            >
              <Icon size={17} strokeWidth={1.6} className="text-white/70 transition-colors group-hover:text-white" />
              <span className="max-w-full truncate px-1 text-[9px] leading-none text-white/40 group-hover:text-white/70">
                {essential.label}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
