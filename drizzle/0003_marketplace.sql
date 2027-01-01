CREATE TYPE "public"."earning_status" AS ENUM('pending', 'eligible', 'available', 'in_payout', 'paid', 'disputed', 'refunding', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."moderation_status" AS ENUM('open', 'confirmed', 'overturned');--> statement-breakpoint
ALTER TYPE "public"."file_purpose" ADD VALUE 'message';--> statement-breakpoint
CREATE TABLE "booking_participants" (
	"booking_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "role_name" NOT NULL,
	"first_joined_at" timestamp with time zone,
	"last_joined_at" timestamp with time zone,
	CONSTRAINT "booking_participants_booking_id_user_id_pk" PRIMARY KEY("booking_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "commission_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bps" integer NOT NULL,
	"reason" text NOT NULL,
	"set_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_rates_range" CHECK ("commission_rates"."bps" between 0 and 5000)
);
--> statement-breakpoint
CREATE TABLE "earnings" (
	"booking_id" uuid PRIMARY KEY NOT NULL,
	"mentor_id" uuid NOT NULL,
	"gross_minor" integer NOT NULL,
	"commission_minor" integer NOT NULL,
	"net_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"status" "earning_status" DEFAULT 'pending' NOT NULL,
	"release_at" timestamp with time zone,
	"payout_id" uuid,
	"is_test" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "earnings_sum" CHECK ("earnings"."gross_minor" = "earnings"."commission_minor" + "earnings"."net_minor" and "earnings"."commission_minor" >= 0 and "earnings"."net_minor" >= 0),
	CONSTRAINT "earnings_payout" CHECK ("earnings"."status" not in ('in_payout', 'paid') or "earnings"."payout_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "moderation_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"place" text NOT NULL,
	"conversation_id" uuid,
	"message_id" uuid,
	"verdict" text NOT NULL,
	"signals" text[] NOT NULL,
	"excerpt" text NOT NULL,
	"status" "moderation_status" DEFAULT 'open' NOT NULL,
	"appeal" text,
	"appealed_at" timestamp with time zone,
	"review_note" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_verdict" CHECK ("moderation_events"."verdict" in ('blocked','flagged'))
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"source_id" uuid NOT NULL,
	"booking_id" uuid,
	"mentor_id" uuid NOT NULL,
	"amount_minor" integer NOT NULL,
	"commission_minor" integer NOT NULL,
	"mentor_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"provider" text NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_once" UNIQUE("kind","source_id"),
	CONSTRAINT "transactions_sum" CHECK ("transactions"."amount_minor" = "transactions"."commission_minor" + "transactions"."mentor_minor")
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"digest" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_events_once" UNIQUE("provider","digest")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "fee_bps" integer;--> statement-breakpoint
-- Written by hand: bookings made before this change keep the rate that their own fee shows.
UPDATE "bookings" SET "fee_bps" = CASE WHEN "price_minor" > 0 THEN round("fee_minor" * 10000.0 / "price_minor")::int ELSE 0 END;--> statement-breakpoint
ALTER TABLE "bookings" ALTER COLUMN "fee_bps" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation_members" ADD COLUMN "last_delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "file_id" uuid;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "confirmed_via" text;--> statement-breakpoint
ALTER TABLE "booking_participants" ADD CONSTRAINT "booking_participants_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_participants" ADD CONSTRAINT "booking_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rates" ADD CONSTRAINT "commission_rates_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earnings" ADD CONSTRAINT "earnings_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earnings" ADD CONSTRAINT "earnings_mentor_id_users_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earnings" ADD CONSTRAINT "earnings_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_events" ADD CONSTRAINT "moderation_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_events" ADD CONSTRAINT "moderation_events_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_events" ADD CONSTRAINT "moderation_events_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_events" ADD CONSTRAINT "moderation_events_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_mentor_id_users_id_fk" FOREIGN KEY ("mentor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "booking_participants_role" ON "booking_participants" USING btree ("booking_id","role");--> statement-breakpoint
CREATE INDEX "booking_participants_user_idx" ON "booking_participants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "commission_rates_created_idx" ON "commission_rates" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "earnings_mentor_idx" ON "earnings" USING btree ("mentor_id","currency","status");--> statement-breakpoint
CREATE INDEX "earnings_release_idx" ON "earnings" USING btree ("status","release_at");--> statement-breakpoint
CREATE INDEX "earnings_payout_idx" ON "earnings" USING btree ("payout_id");--> statement-breakpoint
CREATE INDEX "moderation_user_idx" ON "moderation_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "moderation_status_idx" ON "moderation_events" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "transactions_created_idx" ON "transactions" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "transactions_booking_idx" ON "transactions" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "webhook_events_created_idx" ON "webhook_events" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_file_idx" ON "messages" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "payouts_reference_idx" ON "payouts" USING btree ("reference");--> statement-breakpoint
UPDATE "payouts" SET "confirmed_via" = 'operator' WHERE "status" = 'paid';--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_paid_confirmed" CHECK ("payouts"."status" <> 'paid' or "payouts"."confirmed_via" is not null);--> statement-breakpoint
-- Everything below is written by hand: it carries existing bookings over to the new money tables.
INSERT INTO "booking_participants" ("booking_id", "user_id", "role")
  SELECT "id", "seeker_id", 'seeker'::role_name FROM "bookings" UNION ALL SELECT "id", "mentor_id", 'mentor'::role_name FROM "bookings";
--> statement-breakpoint
-- A payout always took the whole released balance, so an earning belongs to the first payout asked for after its release.
INSERT INTO "earnings" ("booking_id", "mentor_id", "gross_minor", "commission_minor", "net_minor", "currency", "status", "release_at", "payout_id", "is_test", "created_at")
  SELECT b.id, b.mentor_id, b.price_minor, b.fee_minor, b.price_minor - b.fee_minor, b.currency,
    (CASE WHEN b.payment_status = 'refunded' THEN 'refunded' WHEN b.payment_status = 'refund_pending' THEN 'refunding' WHEN b.status = 'disputed' THEN 'disputed'
      WHEN o.status = 'paid' THEN 'paid' WHEN o.id IS NOT NULL THEN 'in_payout' WHEN b.status IN ('completed', 'cancelled') THEN 'eligible' ELSE 'pending' END)::earning_status,
    CASE WHEN b.status = 'completed' THEN b.completed_at + interval '7 days' WHEN b.status = 'cancelled' THEN b.starts_at + interval '7 days' END,
    o.id, p.is_test, p.confirmed_at
  FROM "bookings" b JOIN "payments" p ON p.booking_id = b.id AND p.status = 'succeeded'
  LEFT JOIN LATERAL (SELECT id, status FROM "payouts" WHERE mentor_id = b.mentor_id AND currency = b.currency AND status <> 'failed' AND b.status = 'completed' AND b.payment_status = 'paid'
    AND created_at >= b.completed_at + interval '7 days' ORDER BY created_at LIMIT 1) o ON true;
--> statement-breakpoint
INSERT INTO "transactions" ("kind", "source_id", "booking_id", "mentor_id", "amount_minor", "commission_minor", "mentor_minor", "currency", "provider", "is_test", "created_at")
  SELECT 'payment', p.id, b.id, b.mentor_id, b.price_minor, b.fee_minor, b.price_minor - b.fee_minor, b.currency, p.provider, p.is_test, coalesce(p.confirmed_at, p.created_at)
    FROM "payments" p JOIN "bookings" b ON b.id = p.booking_id WHERE p.status = 'succeeded'
  UNION ALL SELECT 'refund', r.id, b.id, b.mentor_id, -b.price_minor, -b.fee_minor, b.fee_minor - b.price_minor, b.currency, p.provider, p.is_test, r.updated_at
    FROM "refunds" r JOIN "payments" p ON p.id = r.payment_id JOIN "bookings" b ON b.id = p.booking_id WHERE r.status = 'succeeded'
  UNION ALL SELECT 'payout', o.id, NULL, o.mentor_id, -o.amount_minor, 0, -o.amount_minor, o.currency, 'operator', coalesce((SELECT bool_or(e.is_test) FROM "earnings" e WHERE e.payout_id = o.id), false), coalesce(o.paid_at, o.created_at)
    FROM "payouts" o WHERE o.status = 'paid';
--> statement-breakpoint
-- The money book is append-only, even for the application's own database user.
CREATE FUNCTION forbid_transaction_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'transactions is append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER transactions_append_only BEFORE UPDATE OR DELETE ON "transactions" FOR EACH ROW EXECUTE FUNCTION forbid_transaction_change();
