-- Check-in integrity (P0-3): stop server-side fabrication.
-- 1. Drop the fabricated column defaults ("Hourly reflection" intent,
--    forced-true progress) so NULL means "the sender did not say".
-- 2. Add provenance(): every NEW row is REPORTED; historical rows whose
--    content matches the removed fabrication fingerprints are labelled
--    SYSTEM_BACKFILL_LEGACY by this one-shot migration, so analytics can
--    distinguish machine-invented from user-authored values. eventType
--    keeps its PERIODIC column default (backstop only — validation now
--    requires the sender to state it explicitly).

ALTER TABLE "check_ins" ALTER COLUMN "intent" DROP DEFAULT;
ALTER TABLE "check_ins" ALTER COLUMN "progress" DROP DEFAULT;
ALTER TABLE "check_ins" ADD COLUMN "provenance" TEXT NOT NULL DEFAULT 'REPORTED';

UPDATE "check_ins"
SET "provenance" = 'SYSTEM_BACKFILL_LEGACY'
WHERE "intent" = 'Hourly reflection'
   OR "intent" LIKE 'Reflection: %'
   OR ("outcome" IS NOT NULL AND "outcome" = "note");
