/**
 * Shapes shared by the database, the booking flow and the panel for the richer
 * service catalog: occasions (tabs, each with "who are you" choices) and
 * priced options (e.g. Noiva: pré-wedding or the big day).
 */
import { z } from 'zod'

export const occasionSchema = z.object({
  name: z.string().trim().min(2).max(40),
  tagline: z.string().trim().max(200).default(''),
  trialOptional: z.boolean().default(false),
  roles: z.array(z.string().trim().min(2).max(60)).max(8).default([]),
})
export type ServiceOccasion = z.infer<typeof occasionSchema>

export const optionSchema = z.object({
  label: z.string().trim().min(2).max(40),
  priceCents: z.number().int().min(0).max(10_000_000),
  /** Books the whole day: the Luísa stays with the client until the party ends. */
  fullDay: z.boolean().default(false),
})
export type ServiceOption = z.infer<typeof optionSchema>

export const occasionsSchema = z.array(occasionSchema).max(6)
export const optionsSchema = z.array(optionSchema).max(4)

/** Parses the jsonb columns defensively: bad data never breaks a page. */
export function readOccasions(value: unknown): ServiceOccasion[] {
  const parsed = occasionsSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}
export function readOptions(value: unknown): ServiceOption[] {
  const parsed = optionsSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

// ── "Me conta um pouquinho de você" (step 4) ───────────────────────────────

export const SKIN_TYPES = [
  'seca',
  'oleosa',
  'mista',
  'mista pra seca',
  'mista pra oleosa',
  'não sei',
] as const

export const SKIN_MARKS = [
  'acne',
  'manchas de acne',
  'olheiras marcadas',
  'rosácea',
  'vitiligo',
  'cicatriz',
  'melasma',
  'sardas',
  'poros dilatados',
  'linhas de expressão',
] as const

export const profileSchema = z.object({
  preferredName: z.string().trim().max(60).optional(),
  age: z.number().int().min(1).max(120).optional(),
  skinType: z.enum(SKIN_TYPES),
  skinMarks: z.array(z.enum(SKIN_MARKS)).max(SKIN_MARKS.length).default([]),
  hasAllergy: z.boolean(),
})
export type ClientProfile = z.infer<typeof profileSchema>

/** Skin conditions and allergies are health data (LGPD art. 11): consent required. */
export const profileNeedsConsent = (p: Pick<ClientProfile, 'skinMarks' | 'hasAllergy'>) =>
  p.skinMarks.length > 0 || p.hasAllergy

/** Blank rows the panel form offers for options and occasions. */
export const SERVICE_OPTION_ROWS = 3
export const SERVICE_OCCASION_ROWS = 5
