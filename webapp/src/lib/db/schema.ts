import { pgTable, uuid, text, integer, real, timestamp, boolean, primaryKey } from 'drizzle-orm/pg-core'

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

// Track which default books a user has dismissed (so they don't reappear)
export const dismissedDefaultBooks = pgTable('dismissed_default_books', {
  userId: uuid('user_id').notNull(),
  defaultBookId: uuid('default_book_id').notNull().references(() => defaultBooks.id, { onDelete: 'cascade' }),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.defaultBookId] }),
])
