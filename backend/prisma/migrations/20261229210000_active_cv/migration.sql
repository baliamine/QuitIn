-- Keep every existing CV. This only records which file is the active one.
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "active_cv_id" TEXT;
