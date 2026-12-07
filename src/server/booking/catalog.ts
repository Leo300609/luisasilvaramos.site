/**
 * Turns what the client picked (option, occasion, "who are you", trial) into
 * the booking snapshot, on the server. Prices and durations never come from the
 * browser: they are read from the service row here.
 */
import { readOccasions, readOptions } from '../../lib/service-catalog'

import type * as schema from '../db/schema'
import { BookingError } from './errors'

type ServiceRow = typeof schema.services.$inferSelect

export type ServiceChoice = {
  optionIndex?: number | undefined
  occasion?: string | undefined
  occasionRole?: string | undefined
  trialRequested?: boolean | undefined
  /** The option's optional extra (e.g. "Retoque" on the big day). */
  addon?: boolean | undefined
}

export type ResolvedChoice = {
  /** Snapshot shown everywhere: "Noiva · O grande dia", "Eventos e Festas · Casamento". */
  serviceName: string
  priceCents: number
  durationMin: number
  fullDay: boolean
  optionLabel: string | null
  addonLabel: string | null
  occasion: string | null
  occasionRole: string | null
  trialRequested: boolean
}

export function resolveServiceChoice(service: ServiceRow, choice: ServiceChoice): ResolvedChoice {
  const options = readOptions(service.options)
  const occasions = readOccasions(service.occasions)
  const invalid = (message: string) => new BookingError('invalid-input', message)

  let option: (typeof options)[number] | null = null
  if (options.length) {
    option = choice.optionIndex === undefined ? null : (options[choice.optionIndex] ?? null)
    if (!option) throw invalid('Escolha uma das opções do serviço.')
  }

  let occasion: (typeof occasions)[number] | null = null
  let role: string | null = null
  if (occasions.length) {
    occasion = occasions.find((o) => o.name === choice.occasion) ?? null
    if (!occasion) throw invalid('Escolha a ocasião.')
    if (occasion.roles.length) {
      role = occasion.roles.find((r) => r === choice.occasionRole) ?? null
      if (!role) throw invalid('Conte pra gente quem você é no evento.')
    }
  }

  if (choice.addon && !option?.addon) throw invalid('Esse adicional não existe para essa opção.')
  const addon = choice.addon ? (option?.addon ?? null) : null

  const trialAllowed = service.trialOptional || Boolean(occasion?.trialOptional)
  const suffix = option?.label ?? occasion?.name
  const base = suffix ? `${service.name} · ${suffix}` : service.name
  return {
    serviceName: addon ? `${base} + ${addon.label}` : base,
    priceCents: (option?.priceCents ?? service.priceCents) + (addon?.priceCents ?? 0),
    durationMin: service.durationMin,
    fullDay: Boolean(option?.fullDay),
    optionLabel: option?.label ?? null,
    addonLabel: addon?.label ?? null,
    occasion: occasion?.name ?? null,
    occasionRole: role,
    trialRequested: trialAllowed && Boolean(choice.trialRequested),
  }
}
