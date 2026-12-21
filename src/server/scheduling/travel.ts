/**
 * Travel fee and travel time (Phase 0, R4). All appointments happen at the
 * client's address; the Luísa leaves from her base address and comes back.
 */

import { log } from '../../lib/observability/log'

export type TravelRules = {
  minFeeCents: number
  perKmCents: number
  maxRadiusKm: number
  /** Multiplier over the routing time (São Paulo traffic). */
  safetyFactor: number
}

export type Route = {
  distanceKm: number
  durationMin: number
  /** Where the numbers came from: a real road route or the offline estimate. */
  source?: 'route' | 'estimate'
}

export type TravelQuote =
  | { withinRadius: true; feeCents: number; toMin: number; backMin: number; distanceKm: number }
  | { withinRadius: false; distanceKm: number }

const FEE_ROUNDING_CENTS = 500
const TIME_ROUNDING_MIN = 15

/** Quote for a one-way route. Round trip is assumed symmetric. */
export function quoteTravel(route: Route, rules: TravelRules): TravelQuote {
  if (!(route.distanceKm >= 0) || !(route.durationMin >= 0)) {
    throw new Error('Invalid route')
  }
  const distanceKm = Math.round(route.distanceKm * 10) / 10
  if (distanceKm > rules.maxRadiusKm) return { withinRadius: false, distanceKm }

  const roundTripCents = Math.ceil(distanceKm * 2 * rules.perKmCents)
  const raw = Math.max(rules.minFeeCents, roundTripCents)
  const feeCents = Math.ceil(raw / FEE_ROUNDING_CENTS) * FEE_ROUNDING_CENTS

  const oneWay = Math.ceil((route.durationMin * rules.safetyFactor) / TIME_ROUNDING_MIN)
  const minutes = Math.max(1, oneWay) * TIME_ROUNDING_MIN
  return { withinRadius: true, feeCents, toMin: minutes, backMin: minutes, distanceKm }
}

export type GeoPoint = { lat: number; lng: number }

/** Source of routes (Google Routes / OpenRouteService in production; fake in tests). */
export interface RouteProvider {
  route(from: GeoPoint, to: GeoPoint): Promise<Route>
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

/**
 * Real driving route from OpenRouteService (free tier: 2,000 requests a day).
 * Any failure (timeout, quota, no route) falls back to the offline estimate, so
 * a quote is always possible.
 */
export class OpenRouteServiceProvider implements RouteProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fallback: RouteProvider = new EstimatedRouteProvider(),
    private readonly fetcher: Fetcher = fetch,
  ) {}

  async route(from: GeoPoint, to: GeoPoint): Promise<Route> {
    try {
      const response = await this.fetcher(
        // api.openrouteservice.org answers 410 since 2026-11-24; same keys work here.
        'https://api.heigit.org/openrouteservice/v2/directions/driving-car',
        {
          method: 'POST',
          headers: {
            authorization: this.apiKey,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({
            coordinates: [
              [from.lng, from.lat],
              [to.lng, to.lat],
            ],
            // CEP coordinates are street/neighbourhood centres, often more than the
            // default 350 m from a road: let the service snap to one up to 5 km away.
            radiuses: [5000, 5000],
          }),
          signal: AbortSignal.timeout(5000),
        },
      )
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: { code?: number; message?: string } | string
        }
        const code = typeof body.error === 'object' ? body.error?.code : undefined
        log.warn('routes.fallback', { status: response.status, code })
        return this.fallback.route(from, to)
      }
      const data = (await response.json()) as {
        routes?: Array<{ summary?: { distance?: number; duration?: number } }>
      }
      const summary = data.routes?.[0]?.summary
      const meters = Number(summary?.distance)
      const seconds = Number(summary?.duration)
      if (!Number.isFinite(meters) || !Number.isFinite(seconds) || meters < 0 || seconds < 0) {
        log.warn('routes.fallback', { status: response.status, reason: 'no-route' })
        return this.fallback.route(from, to)
      }
      return { distanceKm: meters / 1000, durationMin: seconds / 60, source: 'route' }
    } catch (error) {
      log.warn('routes.fallback', { reason: error instanceof Error ? error.name : 'error' })
      return this.fallback.route(from, to)
    }
  }
}

/**
 * Street-level geocoding (Pelias via HeiGIT/openrouteservice, same key). CEP
 * coordinates are often the centre of the neighbourhood or even the city, so the
 * street and number give a much better point. Returns null when unsure.
 */
export async function geocodeAddress(
  apiKey: string,
  address: { street: string; number: string; city: string; state: string },
  fetcher: Fetcher = fetch,
  /** The CEP's point, when known: biases the search to it (faster and more relevant). */
  near?: GeoPoint,
): Promise<GeoPoint | null> {
  if (!address.street || !address.city) return null
  // Free-text search limited to Brazilian addresses and streets: the structured
  // endpoint took over 4 s in production.
  const params = new URLSearchParams({
    text: `${address.street} ${address.number}, ${address.city}, ${address.state}`.trim(),
    'boundary.country': 'BR',
    layers: 'address,street',
    size: '1',
    ...(near ? { 'focus.point.lat': String(near.lat), 'focus.point.lon': String(near.lng) } : {}),
  })
  try {
    const response = await fetcher(`https://api.heigit.org/pelias/v1/search?${params.toString()}`, {
      headers: { authorization: apiKey, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      log.warn('geocode.fallback', { status: response.status })
      return null
    }
    const data = (await response.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] }
        properties?: { layer?: string }
      }>
    }
    const feature = data.features?.[0]
    // Only street-level answers: a city or neighbourhood centre is no better than the CEP.
    if (!feature || !['address', 'street', 'venue'].includes(feature.properties?.layer ?? '')) {
      return null
    }
    const [lng, lat] = feature.geometry?.coordinates ?? []
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat: lat!, lng: lng! } : null
  } catch (error) {
    log.warn('geocode.fallback', { reason: error instanceof Error ? error.name : 'error' })
    return null
  }
}

/**
 * Offline estimate: great-circle distance × 1.35 road factor at 22 km/h average
 * (urban São Paulo). Used in development/tests and as a fallback if the routing
 * API is down: it errs on the side of more time, never less.
 */
export class EstimatedRouteProvider implements RouteProvider {
  async route(from: GeoPoint, to: GeoPoint): Promise<Route> {
    const distanceKm = haversineKm(from, to) * 1.35
    return { distanceKm, durationMin: (distanceKm / 22) * 60, source: 'estimate' }
  }
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
