-- Task estimate honesty (CS-4): the DB must not invent estimate/priority for
-- a sender who omitted them. The service now stores "none"/NULL explicitly,
-- so the column defaults only ever masked omissions.
ALTER TABLE "tasks" ALTER COLUMN "priority" DROP DEFAULT;
ALTER TABLE "tasks" ALTER COLUMN "planned_duration_minutes" DROP DEFAULT;
