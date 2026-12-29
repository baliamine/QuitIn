-- Additive schema updates for session invalidation, profile names, and private posts.
-- Existing rows keep their data. cover_url is left in place unused so this migration stays non-destructive.

ALTER TYPE "PostVisibility" ADD VALUE IF NOT EXISTS 'PRIVATE';

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "full_name" TEXT;
