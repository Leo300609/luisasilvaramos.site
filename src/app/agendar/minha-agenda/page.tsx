import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { connection } from 'next/server'

import { AppHeader } from '@/components/booking/app-header'
import { MyBooking } from '@/components/booking/my-booking'
import { ResendLinkForm } from '@/components/booking/resend-link-form'
import { StatusPage } from '@/components/status-page'
import { env } from '@/env/server'
import { getClientBooking } from '@/server/booking/manage'
import { googleCalendarLink } from '@/server/booking/ics'
import { BOOKING_COOKIE, isWellFormedToken } from '@/server/booking/tokens'
import { getDb } from '@/server/db/client'
import { bookingFromCookie } from '@/server/http/booking-cookie'
import { bookingConfigured, getKeyRing } from '@/server/runtime'

import '../booking.css'

export const metadata: Metadata = {
  title: 'Minha agenda',
  robots: { index: false, follow: false },
}

export default async function MinhaAgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ novo?: string; link?: string }>
}) {
  await connection()
  const params = await searchParams
  const now = new Date()
  const db = bookingConfigured() ? getDb() : null
  const bookingId = db ? await bookingFromCookie(db, now) : null
  const booking =
    db && bookingId ? await getClientBooking(db, bookingId, { keyRing: getKeyRing(), now }) : null

  if (!booking) {
    return (
      <StatusPage
        kicker="Minha agenda"
        title="Agendamento não encontrado"
        description={
          params.link === 'invalido'
            ? 'Esse link expirou ou não é mais válido. Peça um link novo abaixo ou fale com a Luísa pelo WhatsApp.'
            : 'Para ver o seu agendamento, abra o link que enviamos por e-mail. Se não encontrar, peça outro abaixo.'
        }
        action={{ href: '/agendar', label: 'Fazer um agendamento' }}
        secondary={{ href: '/', label: 'Voltar ao site' }}
      >
        {db && <ResendLinkForm />}
      </StatusPage>
    )
  }

  const calendar = googleCalendarLink({
    uid: booking.id,
    title: `Maquiagem com Luísa Silva Ramos (${booking.serviceName})`,
    description: `${booking.code}. Esteja com o rosto limpo no horário combinado.`,
    location: booking.address,
    start: new Date(booking.startsAt),
    end: new Date(booking.endsAt),
    url: new URL('/agendar/minha-agenda', env.NEXT_PUBLIC_SITE_URL).toString(),
  })

  // The visitor's own token (HttpOnly cookie) shown back to her so she can save the link.
  const token = (await cookies()).get(BOOKING_COOKIE)?.value
  const personalLink =
    token && isWellFormedToken(token)
      ? new URL(`/a/${token}`, env.NEXT_PUBLIC_SITE_URL).toString()
      : null

  return (
    <div className="app">
      <AppHeader subtitle="Minha agenda" />
      <MyBooking
        booking={booking}
        justCreated={params.novo === '1'}
        googleCalendarUrl={calendar}
        personalLink={personalLink}
      />
      <footer className="app-footer">
        © {now.getFullYear()} Luísa Silva Ramos · Maquiadora Profissional
      </footer>
    </div>
  )
}
