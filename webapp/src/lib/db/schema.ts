import { pgTable, uuid, text, integer, timestamp, boolean, primaryKey, uniqueIndex } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

// Book metadata — shared/deduped across users by hash
export const books = pgTable('books', {
  id: text('id').primaryKey(), // matches client-generated crypto.randomUUID()
  title: text('title').notNull(),
  author: text('author'),
  language: text('language').notNull(), // sourceLanguage
  targetLanguage: text('target_language').notNull().default('en'),
  hash: text('hash').unique(),
  format: text('format').notNull(), // 'epub' | 'txt' | 'pdf'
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
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  lemma: text('lemma').notNull(),
  language: text('language').notNull(),
  translation: text('translation').notNull(),
  surfaceForm: text('surface_form').notNull(),
  type: text('type').notNull().default('word'), // 'word' | 'expression'
  encounterCount: integer('encounter_count').notNull().default(0),
  lookupCount: integer('lookup_count').notNull().default(0),
  bookIds: text('book_ids').array().notNull().default(sql`'{}'`),
  firstSeen: timestamp('first_seen', { withTimezone: true }).notNull(),
  lastSeen: timestamp('last_seen', { withTimezone: true }).notNull(),
  lastLookup: timestamp('last_lookup', { withTimezone: true }),
  lastContext: text('last_context'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex('we_lemma_lang_translation_unique').on(table.userId, table.lemma, table.language, table.translation),
])

// Track which default books a user has dismissed (so they don't reappear)
export const dismissedDefaultBooks = pgTable('dismissed_default_books', {
  userId: uuid('user_id').notNull(),
  defaultBookId: uuid('default_book_id').notNull().references(() => defaultBooks.id, { onDelete: 'cascade' }),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.defaultBookId] }),
])
