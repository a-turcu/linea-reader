import { pgTable, uuid, text, integer, smallint, real, timestamp, boolean, jsonb, primaryKey } from 'drizzle-orm/pg-core'
import { sql, type InferSelectModel } from 'drizzle-orm'

// Book metadata — shared/deduped across users by hash
export const books = pgTable('books', {
  id: text('id').primaryKey(), // matches client-generated crypto.randomUUID()
  title: text('title').notNull(),
  author: text('author'),
  language: text('language').notNull(), // sourceLanguage
  targetLanguage: text('target_language').notNull().default('en'),
  hash: text('hash').unique(),
  format: text('format').notNull(), // 'epub' | 'txt'
  paragraphCount: integer('paragraph_count'),
  contentStartIndex: integer('content_start_index'),
  coverUrl: text('cover_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

// Per-user reading state for a book
export const userBooks = pgTable('user_books', {
  userId: uuid('user_id').notNull(),
  bookId: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  lastPage: integer('last_page').default(0),
  translationHidden: boolean('translation_hidden').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.bookId] }),
])

// Per-user preferences (onboarding state, etc.)
export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id').primaryKey(),
  welcomeModalSeen: boolean('welcome_modal_seen').default(false).notNull(),
  readerTutorialSeen: boolean('reader_tutorial_seen').default(false).notNull(),
  role: text('role').default('user').notNull(), // 'user' | 'dev'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// TODO: Track what paragraphs have been translated for a book.
// Will be used for cross-user translation caching (if user B translates
// a paragraph that user A already translated, serve from cache).
export const translationRecords = pgTable('translation_records', {
  id: uuid('id').primaryKey().defaultRandom(),
  bookId: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  paragraphIndex: integer('paragraph_index').notNull(),
  translatedAt: timestamp('translated_at', { withTimezone: true }).defaultNow().notNull(),
  alignedAt: timestamp('aligned_at', { withTimezone: true }),
})

// Subscription state — linked to Lemon Squeezy
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().unique(),
  lemonSqueezyCustomerId: text('lemonsqueezy_customer_id'),
  lemonSqueezySubscriptionId: text('lemonsqueezy_subscription_id').unique(),
  status: text('status').notNull().default('inactive'), // 'active', 'cancelled', 'expired', 'past_due', 'paused', 'inactive'
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// LLM API usage logs — per-request cost tracking
export const usageLogs = pgTable('usage_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  endpoint: text('endpoint').notNull(), // 'translate', 'align', 'detect-content-start'
  model: text('model').notNull(),
  promptTokens: integer('prompt_tokens').notNull(),
  completionTokens: integer('completion_tokens').notNull(),
  totalTokens: integer('total_tokens').notNull(),
  costUsd: real('cost_usd').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

// Default sample books — one per language, available to all users
export const defaultBooks = pgTable('default_books', {
  id: uuid('id').primaryKey().defaultRandom(),
  bookId: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  sourceLanguage: text('source_language').notNull(),
  targetLanguage: text('target_language').notNull().default('en'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

// Per-user vocabulary tracking — synced bidirectionally with IndexedDB
export const wordEncounters = pgTable('word_encounters', {
  userId: uuid('user_id').notNull(),
  surfaceForm: text('surface_form').notNull(),
  language: text('language').notNull(),
  lemma: text('lemma'),
  type: text('type').notNull().default('word'), // 'word' | 'expression'
  encounterCount: integer('encounter_count').notNull().default(0),
  lookupCount: integer('lookup_count').notNull().default(0),
  bookIds: text('book_ids').array().notNull().default(sql`'{}'`),
  firstSeen: timestamp('first_seen', { withTimezone: true }).notNull(),
  lastSeen: timestamp('last_seen', { withTimezone: true }).notNull(),
  lastLookup: timestamp('last_lookup', { withTimezone: true }),
  lastContext: text('last_context'),
  // Retention model fields
  encounterTimestamps: timestamp('encounter_timestamps', { withTimezone: true }).array().notNull().default(sql`'{}'`),
  hoverCount: integer('hover_count').notNull().default(0),
  hoverTimestamps: timestamp('hover_timestamps', { withTimezone: true }).array().notNull().default(sql`'{}'`),
  lookupTimestamps: timestamp('lookup_timestamps', { withTimezone: true }).array().notNull().default(sql`'{}'`),
  // Two-axis knowledge model fields
  correctionCount: integer('correction_count').notNull().default(0),
  frequencyTier: smallint('frequency_tier'), // 1-4, nullable
  // Manual adjustment and translation display
  manualAdjustment: integer('manual_adjustment').notNull().default(0),
  lastTranslation: text('last_translation'),
  sightings: jsonb('sightings').default(sql`'[]'::jsonb`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.surfaceForm, table.language] }),
])

// Track which default books a user has dismissed (so they don't reappear)
export const dismissedDefaultBooks = pgTable('dismissed_default_books', {
  userId: uuid('user_id').notNull(),
  defaultBookId: uuid('default_book_id').notNull().references(() => defaultBooks.id, { onDelete: 'cascade' }),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.defaultBookId] }),
])
