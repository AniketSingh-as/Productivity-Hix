-- Reflection prompt lifecycle (rule 6 + DR-5): prompts delivered to the user
-- and how they resolved (answered/skipped) are tracked as lifecycle records,
-- not fabricated check-in rows. A skipped prompt counts against the
-- denominator honestly.

CREATE TABLE "reflection_prompt_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "delivered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),
    "resolution" TEXT,
    "ref_id" TEXT,

    CONSTRAINT "reflection_prompt_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "reflection_prompt_events_user_id_delivered_at_idx" ON "reflection_prompt_events"("user_id" ASC, "delivered_at" ASC);

ALTER TABLE "reflection_prompt_events" ADD CONSTRAINT "reflection_prompt_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
