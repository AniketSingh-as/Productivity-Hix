-- Timeline v2: Built-in Activity Categories & System Catalog Rules Collection
-- Additive migration only. Creates read-only reference tables without altering user data.

CREATE TABLE IF NOT EXISTS "activity_categories" (
  "id" "ActivityModality" NOT NULL,
  "label" TEXT NOT NULL,
  "short_label" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "permitted_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "color_dark" TEXT NOT NULL,
  "color_light" TEXT NOT NULL,
  "subtle_bg_dark" TEXT NOT NULL,
  "subtle_bg_light" TEXT NOT NULL,
  "sensor_managed" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "activity_categories_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "activity_categories_sort_order_idx"
  ON "activity_categories"("sort_order");

CREATE TABLE IF NOT EXISTS "system_catalog_rules" (
  "id" TEXT NOT NULL,
  "catalog_version" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "match_field" TEXT NOT NULL,
  "match_value" TEXT NOT NULL,
  "path_pattern" TEXT,
  "title_pattern" TEXT,
  "family" "ActivityModality" NOT NULL,
  "group_name" TEXT NOT NULL,
  "activity_type" TEXT NOT NULL,
  "context_label" TEXT,
  "is_enabled_by_default" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "system_catalog_rules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "system_catalog_rules_family_sort_order_idx"
  ON "system_catalog_rules"("family", "sort_order");

CREATE INDEX IF NOT EXISTS "system_catalog_rules_match_field_sort_order_idx"
  ON "system_catalog_rules"("match_field", "sort_order");

ALTER TABLE "system_catalog_rules"
  DROP CONSTRAINT IF EXISTS "system_catalog_rules_family_fkey";

ALTER TABLE "system_catalog_rules"
  ADD CONSTRAINT "system_catalog_rules_family_fkey"
  FOREIGN KEY ("family") REFERENCES "activity_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "activity_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "system_catalog_rules" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "activity_categories" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE "activity_categories" TO service_role;

REVOKE ALL ON TABLE "system_catalog_rules" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE "system_catalog_rules" TO service_role;

DROP POLICY IF EXISTS "service_role_full_access" ON "activity_categories";
CREATE POLICY "service_role_full_access"
  ON "activity_categories"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_full_access" ON "system_catalog_rules";
CREATE POLICY "service_role_full_access"
  ON "system_catalog_rules"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
