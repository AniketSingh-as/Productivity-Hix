-- UserPreference optimistic concurrency revision
ALTER TABLE "user_preferences" ADD COLUMN IF NOT EXISTS "revision" INTEGER NOT NULL DEFAULT 1;

-- LearningAnswer explicit recall mode, optional nullable answer text, self-rating, and skip tracking
ALTER TABLE "learning_answers" ALTER COLUMN "answer" DROP NOT NULL;
ALTER TABLE "learning_answers" ADD COLUMN IF NOT EXISTS "evaluation_mode" TEXT NOT NULL DEFAULT 'typed';
ALTER TABLE "learning_answers" ADD COLUMN IF NOT EXISTS "self_rating" TEXT;
ALTER TABLE "learning_answers" ADD COLUMN IF NOT EXISTS "skipped" BOOLEAN NOT NULL DEFAULT false;

-- Enforce single active focus session per user in Postgres
CREATE UNIQUE INDEX IF NOT EXISTS "work_sessions_single_active_per_user_idx"
  ON "work_sessions" ("user_id")
  WHERE "ended_at" IS NULL;
