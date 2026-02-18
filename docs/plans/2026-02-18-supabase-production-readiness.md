# Supabase All-in-One Production Readiness Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add user accounts, server-side database, auth-gated API, and security hardening to the Interlinear Reader using Supabase as the all-in-one backend.

**Architecture:** Supabase provides auth (GoTrue), Postgres database, and file storage. Drizzle ORM gives type-safe queries against the same Supabase Postgres. The existing IndexedDB (Dexie) stays as the local cache layer — server-side DB stores user metadata, book metadata, and reading progress for cross-device sync. Supabase Auth sessions are managed via cookies using `@supabase/ssr` with Next.js middleware for session refresh.

**Tech Stack:** Supabase (auth + DB + storage), Drizzle ORM, `@supabase/ssr`, Next.js 16 App Router, Upstash Redis (rate limiting)

---

## Phase 0: Supabase Project Setup (MANUAL — User Action Required)

Before any code changes, the user must:

1. **Create a Supabase account** at https://supabase.com
2. **Create a new project** — note the project URL and anon key
3. **Get the database connection string** from Settings > Database > Connection String (URI format)
4. **Create a `.env.local`** file in `webapp/` with:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   DATABASE_URL=postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres
   ```

---

## Phase 1: Supabase Client Setup + Auth Infrastructure

### Task 1: Install dependencies

**Files:**
- Modify: `webapp/package.json`

**Step 1: Install Supabase + Drizzle + auth packages**

```bash
cd webapp && npm install @supabase/ssr @supabase/supabase-js drizzle-orm postgres
```

**Step 2: Install dev dependencies**

```bash
cd webapp && npm install -D drizzle-kit @types/pg
```

**Step 3: Verify installation**

Run: `cd webapp && npm ls @supabase/ssr drizzle-orm`
Expected: Both packages listed without errors

**Step 4: Commit**

```bash
git add webapp/package.json webapp/package-lock.json
git commit -m "feat: add Supabase, Drizzle ORM dependencies"
```

---

### Task 2: Create Supabase client utilities

**Files:**
- Create: `webapp/src/lib/supabase/server.ts`
- Create: `webapp/src/lib/supabase/client.ts`

**Step 1: Create server-side Supabase client**

`webapp/src/lib/supabase/server.ts`:
```typescript
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Called from Server Component — middleware handles refresh
          }
        },
      },
    }
  )
}
```

**Step 2: Create browser-side Supabase client**

`webapp/src/lib/supabase/client.ts`:
```typescript
import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
```

**Step 3: Commit**

```bash
git add webapp/src/lib/supabase/
git commit -m "feat: add Supabase server and browser client utilities"
```

---

### Task 3: Create Next.js middleware for session refresh

**Files:**
- Create: `webapp/src/middleware.ts`

**Step 1: Create middleware**

`webapp/src/middleware.ts`:
```typescript
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session — must happen before any auth checks
  const { data: { user } } = await supabase.auth.getUser()

  // Protected routes: redirect to /login if not authenticated
  const isProtectedRoute = request.nextUrl.pathname.startsWith('/library') ||
    request.nextUrl.pathname.startsWith('/reader')
  const isAuthRoute = request.nextUrl.pathname.startsWith('/login') ||
    request.nextUrl.pathname.startsWith('/signup') ||
    request.nextUrl.pathname.startsWith('/auth')

  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Redirect logged-in users away from auth pages
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/library'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
```

**Step 2: Commit**

```bash
git add webapp/src/middleware.ts
git commit -m "feat: add auth middleware with session refresh and route protection"
```

---

### Task 4: Create login and signup pages

**Files:**
- Create: `webapp/src/app/login/page.tsx`
- Create: `webapp/src/app/signup/page.tsx`
- Create: `webapp/src/app/auth/callback/route.ts`

**Step 1: Create login page**

`webapp/src/app/login/page.tsx` — email/password login form with link to signup. Uses Supabase browser client `signInWithPassword`. On success, `router.push('/library')`. Styled with DaisyUI (card, input, btn classes matching the dark theme).

**Step 2: Create signup page**

`webapp/src/app/signup/page.tsx` — email/password signup form. Uses `supabase.auth.signUp()`. Shows confirmation message after signup. Link back to login.

**Step 3: Create auth callback route**

`webapp/src/app/auth/callback/route.ts` — handles the OAuth/email confirmation callback. Exchanges the code for a session using `supabase.auth.exchangeCodeForSession(code)`, then redirects to `/library`.

**Step 4: Update root page redirect**

Modify `webapp/src/app/page.tsx` — change redirect from `/library` to `/login` (middleware will handle the redirect to `/library` if already authenticated, but the default landing should be login for unauthenticated users).

**Step 5: Commit**

```bash
git add webapp/src/app/login/ webapp/src/app/signup/ webapp/src/app/auth/ webapp/src/app/page.tsx
git commit -m "feat: add login, signup pages and auth callback"
```

---

### Task 5: Add auth state to layout and header

**Files:**
- Modify: `webapp/src/app/layout.tsx`
- Modify: `webapp/src/app/reader/components/ReaderHeader.tsx`
- Modify: `webapp/src/app/library/page.tsx`

**Step 1: No provider needed in layout**

Supabase SSR uses cookies — no React context provider required. The layout stays clean. Just verify the dark theme class is still applied.

**Step 2: Add sign-out button to ReaderHeader**

Add a sign-out button to `ReaderHeader.tsx`. Use the browser Supabase client to call `supabase.auth.signOut()`, then `router.push('/login')`.

**Step 3: Add user info and sign-out to library page**

Show the user's email and a sign-out button in the library page header area.

**Step 4: Commit**

```bash
git add webapp/src/app/reader/components/ReaderHeader.tsx webapp/src/app/library/page.tsx
git commit -m "feat: add sign-out buttons to reader header and library"
```

---

## Phase 2: Database Schema + Drizzle ORM

### Task 6: Create Drizzle schema

**Files:**
- Create: `webapp/src/lib/db/schema.ts`
- Create: `webapp/src/lib/db/drizzle.ts`
- Create: `webapp/drizzle.config.ts`

**Step 1: Create database schema**

`webapp/src/lib/db/schema.ts`:
```typescript
import { pgTable, uuid, text, integer, timestamp, boolean, jsonb, primaryKey } from 'drizzle-orm/pg-core'

// Book metadata — shared/deduped across users by hash
export const books = pgTable('books', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  author: text('author'),
  language: text('language').notNull(),
  hash: text('hash').unique(),
  format: text('format').notNull(), // 'epub' | 'txt'
  paragraphCount: integer('paragraph_count'),
  coverUrl: text('cover_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

// Per-user reading state for a book
export const userBooks = pgTable('user_books', {
  userId: uuid('user_id').notNull(),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  lastPage: integer('last_page').default(0),
  translationHidden: boolean('translation_hidden').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.bookId] }),
])

// Track what paragraphs have been translated for a book
export const translationRecords = pgTable('translation_records', {
  id: uuid('id').primaryKey().defaultRandom(),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  paragraphIndex: integer('paragraph_index').notNull(),
  translatedAt: timestamp('translated_at', { withTimezone: true }).defaultNow().notNull(),
  alignedAt: timestamp('aligned_at', { withTimezone: true }),
})
```

**Step 2: Create Drizzle client**

`webapp/src/lib/db/drizzle.ts`:
```typescript
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

const client = postgres(process.env.DATABASE_URL!)
export const db = drizzle(client, { schema })
```

**Step 3: Create Drizzle config**

`webapp/drizzle.config.ts`:
```typescript
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
})
```

**Step 4: Generate and run initial migration**

```bash
cd webapp && npx drizzle-kit generate
cd webapp && npx drizzle-kit push
```

**Step 5: Commit**

```bash
git add webapp/src/lib/db/ webapp/drizzle.config.ts webapp/drizzle/
git commit -m "feat: add Drizzle schema with books, user_books, translation_records tables"
```

---

### Task 7: Set up Row Level Security (RLS) in Supabase

**Files:**
- Create: `webapp/supabase/migrations/001_rls_policies.sql`

**Step 1: Write RLS migration SQL**

This SQL enables RLS on all tables and creates policies so users can only access their own data. Run this via the Supabase SQL Editor (Dashboard > SQL Editor).

```sql
-- Enable RLS on all tables
ALTER TABLE books ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE translation_records ENABLE ROW LEVEL SECURITY;

-- Books: anyone authenticated can read (books are shared), only insert if authenticated
CREATE POLICY "Authenticated users can read books" ON books
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert books" ON books
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- User books: users can only access their own records
CREATE POLICY "Users can read own user_books" ON user_books
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own user_books" ON user_books
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own user_books" ON user_books
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own user_books" ON user_books
  FOR DELETE USING (auth.uid() = user_id);

-- Translation records: accessible by authenticated users (shared data)
CREATE POLICY "Authenticated users can read translation_records" ON translation_records
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can insert translation_records" ON translation_records
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
```

**Step 2: USER ACTION — Run the SQL in Supabase Dashboard SQL Editor**

**Step 3: Commit the SQL file for reference**

```bash
git add webapp/supabase/
git commit -m "feat: add RLS policies for multi-user data isolation"
```

---

## Phase 3: Wire Auth into API Proxy

### Task 8: Add auth check to API proxy route

**Files:**
- Modify: `webapp/src/app/api/[...path]/route.ts`

**Step 1: Add auth verification to proxy**

Update the API proxy to verify the user is authenticated before forwarding requests to RunPod. Use the server-side Supabase client to check the session.

```typescript
import { createClient } from '@/lib/supabase/server'
// ... existing imports

async function proxyRequest(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  // Auth check — reject unauthenticated requests
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // ... existing proxy logic
}
```

**Step 2: Commit**

```bash
git add webapp/src/app/api/[...path]/route.ts
git commit -m "feat: add auth check to API proxy route"
```

---

## Phase 4: Sync Layer — Bridge IndexedDB with Supabase

### Task 9: Create server actions for book sync

**Files:**
- Create: `webapp/src/lib/db/actions.ts`

**Step 1: Create server actions**

Server actions that sync book metadata and reading progress between the client and Supabase. These are called from the client when:
- A new book is imported (upsert book metadata + create user_book record)
- Reading progress changes (update user_book.last_page)
- A book is deleted (remove user_book record)
- User loads library (fetch user's books from server)

```typescript
'use server'

import { db } from './drizzle'
import { books, userBooks } from './schema'
import { eq, and } from 'drizzle-orm'
import { createClient } from '@/lib/supabase/server'

export async function syncBookToServer(bookData: {
  id: string
  title: string
  author?: string
  language: string
  hash?: string
  format: string
  paragraphCount?: number
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // Upsert book metadata
  await db.insert(books).values({
    id: bookData.id,
    title: bookData.title,
    author: bookData.author,
    language: bookData.language,
    hash: bookData.hash,
    format: bookData.format,
    paragraphCount: bookData.paragraphCount,
  }).onConflictDoNothing()

  // Create user-book association
  await db.insert(userBooks).values({
    userId: user.id,
    bookId: bookData.id,
  }).onConflictDoNothing()
}

export async function updateReadingProgress(bookId: string, lastPage: number) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await db.update(userBooks)
    .set({ lastPage, updatedAt: new Date() })
    .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
}

export async function getUserBooks() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  return db.select({
    bookId: userBooks.bookId,
    lastPage: userBooks.lastPage,
    translationHidden: userBooks.translationHidden,
    title: books.title,
    author: books.author,
    language: books.language,
    format: books.format,
    paragraphCount: books.paragraphCount,
    addedAt: userBooks.createdAt,
  })
  .from(userBooks)
  .innerJoin(books, eq(userBooks.bookId, books.id))
  .where(eq(userBooks.userId, user.id))
}

export async function removeUserBook(bookId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await db.delete(userBooks)
    .where(and(eq(userBooks.userId, user.id), eq(userBooks.bookId, bookId)))
}
```

**Step 2: Commit**

```bash
git add webapp/src/lib/db/actions.ts
git commit -m "feat: add server actions for book sync between client and Supabase"
```

---

### Task 10: Integrate sync into existing flows

**Files:**
- Modify: `webapp/src/app/library/components/ImportDialog.tsx` — call `syncBookToServer()` after successful import
- Modify: `webapp/src/app/library/components/DeleteConfirmDialog.tsx` — call `removeUserBook()` on delete
- Modify: `webapp/src/app/reader/components/Reader.tsx` — call `updateReadingProgress()` on page change (debounced)
- Modify: `webapp/src/lib/db.ts` — keep all existing IndexedDB logic unchanged (it remains the local cache)

**Step 1: Add sync call to ImportDialog after book save**

After `storageService.saveBook()` and `storageService.saveBookContent()` succeed, call the server action:

```typescript
import { syncBookToServer } from '@/lib/db/actions'
// ... after successful import
await syncBookToServer({
  id: book.id,
  title: book.title,
  author: book.author,
  language: book.language,
  hash: book.hash,
  format: book.format,
  paragraphCount: content.paragraphs.length,
})
```

**Step 2: Add sync call to DeleteConfirmDialog**

```typescript
import { removeUserBook } from '@/lib/db/actions'
// ... after storageService.deleteBook(bookId)
await removeUserBook(bookId)
```

**Step 3: Add debounced progress sync to Reader**

In `Reader.tsx`, when `currentPage` changes, debounce-call `updateReadingProgress(bookId, currentPage)`. Use a 2-second debounce to avoid excessive writes.

**Step 4: Commit**

```bash
git add webapp/src/app/library/components/ImportDialog.tsx webapp/src/app/library/components/DeleteConfirmDialog.tsx webapp/src/app/reader/components/Reader.tsx
git commit -m "feat: integrate server sync into import, delete, and reading flows"
```

---

## Phase 5: Security Headers

### Task 11: Add security headers to Next.js config

**Files:**
- Modify: `webapp/next.config.ts`

**Step 1: Add security headers**

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' blob: data: https://*.supabase.co",
              "font-src 'self'",
              "connect-src 'self' https://*.supabase.co https://*.runpod.ai",
            ].join('; '),
          },
        ],
      },
    ]
  },
};

export default nextConfig;
```

**Step 2: Verify dev server still works**

Run: `cd webapp && npm run dev`
Check: App loads at http://localhost:3000, no CSP errors in browser console

**Step 3: Commit**

```bash
git add webapp/next.config.ts
git commit -m "feat: add security headers (CSP, HSTS, X-Frame-Options)"
```

---

## Phase 6: Verification

### Task 12: End-to-end verification

1. **Start the dev server**: `cd webapp && npm run dev`
2. **Visit http://localhost:3000** — should redirect to `/login`
3. **Sign up** with a test email/password
4. **Check Supabase Dashboard** — user should appear in Auth > Users
5. **After login** — should redirect to `/library`
6. **Import a book** — should save to IndexedDB AND create records in Supabase `books` + `user_books` tables
7. **Open the book** — reader should work as before
8. **Navigate pages** — reading progress should update in Supabase `user_books.last_page`
9. **Sign out** — should redirect to `/login`
10. **Check browser Network tab** — API proxy calls should include auth cookies
11. **Check Response Headers** — security headers (CSP, HSTS, etc.) should be present

---

## Files Summary

### New files:
- `webapp/src/lib/supabase/server.ts` — server-side Supabase client
- `webapp/src/lib/supabase/client.ts` — browser-side Supabase client
- `webapp/src/middleware.ts` — auth session refresh + route protection
- `webapp/src/app/login/page.tsx` — login page
- `webapp/src/app/signup/page.tsx` — signup page
- `webapp/src/app/auth/callback/route.ts` — auth callback handler
- `webapp/src/lib/db/schema.ts` — Drizzle database schema
- `webapp/src/lib/db/drizzle.ts` — Drizzle client instance
- `webapp/src/lib/db/actions.ts` — server actions for sync
- `webapp/drizzle.config.ts` — Drizzle Kit config
- `webapp/supabase/migrations/001_rls_policies.sql` — RLS policies

### Modified files:
- `webapp/package.json` — new dependencies
- `webapp/next.config.ts` — security headers
- `webapp/src/app/page.tsx` — update root redirect
- `webapp/src/app/api/[...path]/route.ts` — add auth check
- `webapp/src/app/library/components/ImportDialog.tsx` — sync on import
- `webapp/src/app/library/components/DeleteConfirmDialog.tsx` — sync on delete
- `webapp/src/app/reader/components/Reader.tsx` — sync reading progress
- `webapp/src/app/reader/components/ReaderHeader.tsx` — add sign-out
- `webapp/src/app/library/page.tsx` — add user info + sign-out

### Unchanged:
- `webapp/src/lib/db.ts` — IndexedDB stays as-is (local cache layer)
- All reader/interlinear/alignment components — no changes needed
- All stores — keep working with IndexedDB as before
