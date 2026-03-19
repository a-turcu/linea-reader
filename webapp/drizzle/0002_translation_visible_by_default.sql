ALTER TABLE "user_books" ALTER COLUMN "translation_hidden" SET DEFAULT false;
-- Flip existing rows that were set to true by the old default
UPDATE "user_books" SET "translation_hidden" = false WHERE "translation_hidden" = true;