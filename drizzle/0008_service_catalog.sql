ALTER TABLE "bookings" ADD COLUMN "profile_enc" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "option_label" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "occasion" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "occasion_role" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "trial_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "full_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "includes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "trial_optional" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "occasions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "options" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- New catalog defined by the Luísa (Nov 2026): Social, Eventos e Festas (tabs), Noiva (options).
-- Every make-up takes up to 2h; the big day of a bride reserves the whole day.
-- Bookings keep their own snapshot of name and price, so old bookings are unaffected.
UPDATE "services" SET
  "name" = 'Social',
  "category" = 'Social',
  "duration_min" = 120,
  "price_cents" = 10000,
  "description" = 'O evento pode ser simples, mas sua beleza sempre em 1º lugar.',
  "includes" = ARRAY['aniversários', 'confraternizações', 'palestras', 'sessão de fotos'],
  "sort_order" = 1,
  "updated_at" = now()
WHERE "slug" = 'social';--> statement-breakpoint
UPDATE "services" SET
  "name" = 'Eventos e Festas',
  "category" = 'Eventos e Festas',
  "duration_min" = 120,
  "price_cents" = 28000,
  "description" = 'Casamentos, formaturas e aniversários: escolha a sua ocasião.',
  "occasions" = '[
    {"name": "Casamento", "tagline": "Resistente para aguentar fortes emoções.", "trialOptional": false,
     "roles": ["parente (mãe, irmã, avó, etc.)", "madrinha", "convidada"]},
    {"name": "Formatura", "tagline": "Marcante e fotogênica para comemorar mais uma conquista.", "trialOptional": true,
     "roles": ["formanda", "parente (mãe, irmã, avó, etc.)", "amiga"]},
    {"name": "Aniversários", "tagline": "Sua super festa merece uma super make.", "trialOptional": true,
     "roles": ["debutante/aniversariante", "parente (mãe, irmã, avó, etc.)", "convidada"]}
  ]'::jsonb,
  "sort_order" = 2,
  "updated_at" = now()
WHERE "slug" = 'eventos';--> statement-breakpoint
UPDATE "services" SET
  "name" = 'Noiva',
  "category" = 'Noiva',
  "duration_min" = 120,
  "price_cents" = 10000,
  "description" = 'Do altar à festa, radiante pra viver o seu grande dia.',
  "trial_optional" = true,
  "options" = '[
    {"label": "Pré-wedding", "priceCents": 10000, "fullDay": false},
    {"label": "O grande dia", "priceCents": 50000, "fullDay": true}
  ]'::jsonb,
  "sort_order" = 3,
  "updated_at" = now()
WHERE "slug" = 'noiva';--> statement-breakpoint
-- Formatura now lives inside Eventos e Festas.
UPDATE "services" SET "active" = false, "sort_order" = 9, "updated_at" = now() WHERE "slug" = 'formatura';
