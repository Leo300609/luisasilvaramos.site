import { describe, expect, it } from 'vitest'

import { profileNeedsConsent, readOccasions, readOptions } from '@/lib/service-catalog'
import { resolveServiceChoice } from '@/server/booking/catalog'
import type * as schema from '@/server/db/schema'

const base: typeof schema.services.$inferSelect = {
  id: 1,
  slug: 'x',
  name: 'Serviço',
  category: 'X',
  durationMin: 120,
  priceCents: 10000,
  description: '',
  includes: [],
  trialOptional: false,
  occasions: [],
  options: [],
  active: true,
  sortOrder: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
}
const noiva = {
  ...base,
  name: 'Noiva',
  trialOptional: true,
  options: [
    { label: 'Pré-wedding', priceCents: 10000, fullDay: false },
    { label: 'O grande dia', priceCents: 50000, fullDay: true },
  ],
}
const eventos = {
  ...base,
  name: 'Eventos e Festas',
  priceCents: 28000,
  occasions: [
    { name: 'Casamento', tagline: '', trialOptional: false, roles: ['madrinha', 'convidada'] },
    { name: 'Formatura', tagline: '', trialOptional: true, roles: ['formanda'] },
  ],
}

describe('resolveServiceChoice', () => {
  it('a plain service keeps its own name and price', () => {
    expect(resolveServiceChoice(base, {})).toMatchObject({
      serviceName: 'Serviço',
      priceCents: 10000,
      fullDay: false,
      trialRequested: false,
    })
  })

  it('options set the price, the name suffix and the whole day (from the server row)', () => {
    expect(resolveServiceChoice(noiva, { optionIndex: 1, trialRequested: true })).toMatchObject({
      serviceName: 'Noiva · O grande dia',
      priceCents: 50000,
      fullDay: true,
      optionLabel: 'O grande dia',
      trialRequested: true,
    })
    expect(() => resolveServiceChoice(noiva, {})).toThrow(/opções/)
    expect(() => resolveServiceChoice(noiva, { optionIndex: 5 })).toThrow(/opções/)
  })

  it('occasions require a known occasion and role; trial only where offered', () => {
    expect(
      resolveServiceChoice(eventos, {
        occasion: 'Casamento',
        occasionRole: 'madrinha',
        trialRequested: true,
      }),
    ).toMatchObject({
      serviceName: 'Eventos e Festas · Casamento',
      priceCents: 28000,
      occasion: 'Casamento',
      occasionRole: 'madrinha',
      trialRequested: false,
    })
    expect(
      resolveServiceChoice(eventos, {
        occasion: 'Formatura',
        occasionRole: 'formanda',
        trialRequested: true,
      }).trialRequested,
    ).toBe(true)
    expect(() => resolveServiceChoice(eventos, { occasion: 'Show' })).toThrow(/ocasião/)
    expect(() =>
      resolveServiceChoice(eventos, { occasion: 'Casamento', occasionRole: 'noiva' }),
    ).toThrow(/quem você é/)
  })
})

describe('catalog helpers', () => {
  it('bad jsonb never breaks a page', () => {
    expect(readOptions('lixo')).toEqual([])
    expect(readOccasions([{ nome: 'x' }])).toEqual([])
  })

  it('skin conditions or allergies need health-data consent', () => {
    expect(profileNeedsConsent({ skinMarks: [], hasAllergy: false })).toBe(false)
    expect(profileNeedsConsent({ skinMarks: ['melasma'], hasAllergy: false })).toBe(true)
    expect(profileNeedsConsent({ skinMarks: [], hasAllergy: true })).toBe(true)
  })
})

describe('bride options: packages and the "retoque" add-on', () => {
  const bride = {
    ...base,
    name: 'Noiva',
    options: [
      {
        label: 'O grande dia',
        priceCents: 50000,
        fullDay: true,
        isPackage: false,
        description: '',
        addon: { label: 'Retoque', priceCents: 15000, description: 'Fico na festa.' },
      },
      {
        label: 'Pré-wedding + o grande dia',
        priceCents: 55000,
        fullDay: true,
        isPackage: true,
        description: '',
        addon: null,
      },
    ],
  }

  it('the add-on adds its price and shows in the name', () => {
    expect(resolveServiceChoice(bride, { optionIndex: 0, addon: true })).toMatchObject({
      serviceName: 'Noiva · O grande dia + Retoque',
      priceCents: 65000,
      addonLabel: 'Retoque',
      fullDay: true,
    })
    expect(resolveServiceChoice(bride, { optionIndex: 0 })).toMatchObject({
      priceCents: 50000,
      addonLabel: null,
    })
  })

  it('refuses an add-on the option does not offer', () => {
    expect(() => resolveServiceChoice(bride, { optionIndex: 1, addon: true })).toThrow(/adicional/)
  })

  it('old rows without the new fields still parse (defaults)', () => {
    expect(readOptions([{ label: 'Pré-wedding', priceCents: 10000, fullDay: false }])).toEqual([
      {
        label: 'Pré-wedding',
        priceCents: 10000,
        fullDay: false,
        isPackage: false,
        description: '',
        addon: null,
      },
    ])
  })
})
