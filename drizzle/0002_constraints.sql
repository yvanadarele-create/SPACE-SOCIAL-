-- A mentor can never hold two live sessions that overlap. "requested" is left out
-- on purpose: several people may ask for the same time, and the mentor picks one.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_mentor_overlap"
  EXCLUDE USING gist ("mentor_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&)
  WHERE ("status" IN ('accepted', 'awaiting_payment', 'confirmed'));
--> statement-breakpoint
-- The audit trail is append-only, even for the application's own database user.
CREATE FUNCTION forbid_audit_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.actor_id IS NULL AND OLD.actor_id IS NOT NULL AND NEW.event = OLD.event AND NEW.metadata = OLD.metadata THEN
    RETURN NEW; -- ON DELETE SET NULL when an account row is removed
  END IF;
  RAISE EXCEPTION 'audit_logs is append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION forbid_audit_update();
