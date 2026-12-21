import { describe, expect, it } from 'vitest'

import {
  EstimatedRouteProvider,
  haversineKm,
  OpenRouteServiceProvider,
  quoteTravel,
} from '@/server/scheduling/travel'

const rules = { minFeeCents: 3000, perKmCents: 250, maxRadiusKm: 40, safetyFactor: 1.3 }

describe('quoteTravel', () => {
  it('charges the minimum fee for short trips', () => {
    expect(quoteTravel({ distanceKm: 3, durationMin: 10 }, rules)).toEqual({
      withinRadius: true,
      feeCents: 3000,
      toMin: 15,
      backMin: 15,
      distanceKm: 3,
    })
  })

  it('charges per km of the round trip, rounded up to R$ 5', () => {
    // 12.3 km × 2 × R$ 2,50 = R$ 61,50 → R$ 65,00; 32 min × 1.3 = 41.6 → 45 min
    expect(quoteTravel({ distanceKm: 12.3, durationMin: 32 }, rules)).toMatchObject({
      feeCents: 6500,
      toMin: 45,
      backMin: 45,
    })
  })

  it('refuses addresses beyond the service radius', () => {
    expect(quoteTravel({ distanceKm: 40.1, durationMin: 60 }, rules)).toEqual({
      withinRadius: false,
      distanceKm: 40.1,
    })
  })

  it('never returns zero travel time', () => {
    expect(quoteTravel({ distanceKm: 0, durationMin: 0 }, rules)).toMatchObject({ toMin: 15 })
  })

  it('rejects invalid routes', () => {
    expect(() => quoteTravel({ distanceKm: Number.NaN, durationMin: 1 }, rules)).toThrow()
  })
})

describe('route estimation', () => {
  it('haversine: Praça da Sé → Av. Paulista ≈ 2.6 km', () => {
    const km = haversineKm({ lat: -23.5503, lng: -46.6339 }, { lat: -23.5614, lng: -46.6559 })
    expect(km).toBeGreaterThan(2.4)
    expect(km).toBeLessThan(2.8)
  })

  it('estimated provider is conservative (road factor and slow urban speed)', async () => {
    const route = await new EstimatedRouteProvider().route(
      { lat: -23.5503, lng: -46.6339 },
      { lat: -23.5614, lng: -46.6559 },
    )
    expect(route.distanceKm).toBeGreaterThan(3.3)
    expect(route.durationMin).toBeGreaterThan(9)
  })
})

describe('OpenRouteServiceProvider', () => {
  const from = { lat: -23.54, lng: -46.31 }
  const to = { lat: -23.6, lng: -46.25 }
  const fallback = { route: async () => ({ distanceKm: 99, durationMin: 99 }) }
  const reply = (status: number, body: unknown) => async () =>
    new Response(JSON.stringify(body), { status })

  it('uses the real road distance and time (meters and seconds)', async () => {
    let sent: { url: string; init?: RequestInit } | undefined
    const provider = new OpenRouteServiceProvider('k'.repeat(30), fallback, async (url, init) => {
      sent = { url, ...(init ? { init } : {}) }
      return new Response(
        JSON.stringify({ routes: [{ summary: { distance: 13_000, duration: 1_200 } }] }),
      )
    })
    expect(await provider.route(from, to)).toEqual({
      distanceKm: 13,
      durationMin: 20,
      source: 'route',
    })
    // ORS takes [lng, lat] and the key in the Authorization header.
    expect(JSON.parse(String(sent!.init!.body))).toEqual({
      coordinates: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
      radiuses: [5000, 5000],
    })
    expect((sent!.init!.headers as Record<string, string>).authorization).toBe('k'.repeat(30))
  })

  it('falls back to the estimate on errors, quota or malformed answers', async () => {
    for (const fetcher of [
      reply(429, { error: 'quota' }),
      reply(200, { routes: [] }),
      async () => {
        throw new Error('timeout')
      },
    ]) {
      const provider = new OpenRouteServiceProvider('k'.repeat(30), fallback, fetcher)
      expect(await provider.route(from, to)).toEqual({ distanceKm: 99, durationMin: 99 })
    }
  })

  it('a 13 km road trip at R$ 2,50/km (round trip) costs R$ 65', () => {
    const q = quoteTravel(
      { distanceKm: 13, durationMin: 20 },
      { minFeeCents: 1500, perKmCents: 250, maxRadiusKm: 40, safetyFactor: 1.3 },
    )
    expect(q).toMatchObject({ withinRadius: true, feeCents: 6500 })
  })
})
