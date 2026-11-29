import Link from 'next/link'

import { ChevronLeft } from '@/components/site/icons'
import { LsrMonogram } from '@/components/site/monograms'

export function AppHeader({
  subtitle,
  showMyBooking = false,
}: {
  subtitle: string
  /** Shows the "Meu agendamento" shortcut (booking flow only). */
  showMyBooking?: boolean
}) {
  return (
    <header className="app-header">
      <div className="app-wrap">
        <Link href="/" className="app-brand">
          <LsrMonogram size={46} />
          <span>
            <span>Luísa Ramos</span>
            <span>
              {subtitle}
              <span className="sr-only">, voltar ao site</span>
            </span>
          </span>
        </Link>
        {showMyBooking && (
          <Link href="/agendar/minha-agenda" className="app-mine">
            Minha agenda
          </Link>
        )}
        <Link href="/" className="app-btn app-btn-ghost app-back">
          <ChevronLeft size={18} />
          Voltar ao site
        </Link>
      </div>
    </header>
  )
}
