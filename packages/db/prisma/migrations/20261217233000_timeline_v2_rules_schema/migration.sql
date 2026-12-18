-- Timeline v2: Structured Rule Conditions, Activity Type Assignment, and Per-Account Catalog Exceptions
-- Additive migration only. Does not alter or drop existing columns/rows.

ALTER TABLE "user_activity_rules"
  ADD COLUMN IF NOT EXISTS "assigned_activity_type" TEXT,
  ADD COLUMN IF NOT EXISTS "condition_json" JSONB;

CREATE TABLE IF NOT EXISTS "user_system_rule_exceptions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "system_rule_id" TEXT NOT NULL,
  "disabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "user_system_rule_exceptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_system_rule_exceptions_user_id_system_rule_id_key"
  ON "user_system_rule_exceptions"("user_id", "system_rule_id");

CREATE INDEX IF NOT EXISTS "user_system_rule_exceptions_user_id_idx"
  ON "user_system_rule_exceptions"("user_id");

ALTER TABLE "user_system_rule_exceptions"
  DROP CONSTRAINT IF EXISTS "user_system_rule_exceptions_user_id_fkey";

ALTER TABLE "user_system_rule_exceptions"
  ADD CONSTRAINT "user_system_rule_exceptions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_system_rule_exceptions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "user_system_rule_exceptions" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE "user_system_rule_exceptions" TO service_role;

DROP POLICY IF EXISTS "service_role_full_access" ON "user_system_rule_exceptions";
CREATE POLICY "service_role_full_access"
  ON "user_system_rule_exceptions"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
