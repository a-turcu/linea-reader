CREATE TABLE "word_encounters" (
	"user_id" uuid NOT NULL,
	"surface_form" text NOT NULL,
	"language" text NOT NULL,
	"lemma" text,
	"type" text DEFAULT 'word' NOT NULL,
	"encounter_count" integer DEFAULT 0 NOT NULL,
	"lookup_count" integer DEFAULT 0 NOT NULL,
	"book_ids" text[] DEFAULT '{}' NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"last_lookup" timestamp with time zone,
	"last_context" text,
	CONSTRAINT "word_encounters_pkey" PRIMARY KEY("user_id","surface_form","language")
);

-- Index for fetching all vocabulary for a user+language (dashboard, sync)
CREATE INDEX "word_encounters_user_language_idx" ON "word_encounters" ("user_id", "language");
