ALTER TABLE "bookings" ADD COLUMN "addon_label" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "travel_fee_on_request" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "travel_fee_estimate_cents" integer;--> statement-breakpoint
ALTER TABLE "schedule_settings" ADD COLUMN "travel_fee_on_request" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- The Luísa (Dec 2026): the trial make-up is optional in every tab, Casamento included.
UPDATE "services" SET
  "occasions" = (
    SELECT jsonb_agg(
      CASE WHEN o->>'name' = 'Casamento' THEN jsonb_set(o, '{trialOptional}', 'true') ELSE o END
      ORDER BY ord
    )
    FROM jsonb_array_elements("occasions") WITH ORDINALITY AS t(o, ord)
  ),
  "updated_at" = now()
WHERE "slug" = 'eventos' AND jsonb_array_length("occasions") > 0;
