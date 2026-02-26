# Ensure-Synced Library Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make library sync reliable — local books always appear in the online database, deletes are always reflected, and stale server entries don't cause confusing UI.

**Architecture:** Add an "ensure-synced" step during library load that pushes unsynced local books to the server. Make import sync awaited (not fire-and-forget). Make delete sync awaited. Fix download-from-server flow to only count books that actually download successfully.

**Tech Stack:** Next.js server actions, Drizzle ORM, Supabase Storage, IndexedDB (Dexie)

---

### Task 1: Add `ensureBooksSynced` server action

**Files:**
- Modify: `webapp/src/lib/db/actions.ts`

**Step 1: Add the new server action**

Add after `syncBookToServer`:

```typescript
/**
 * Ensure multiple books exist on the server.
 * Accepts an array of book metadata from local IndexedDB and upserts any missing ones.
 * Returns the set of bookIds that are now confirmed on the server.
 */
export async function ensureBooksSynced(localBooks: Array<{
  id: string
  title: string
  author?: string
  language: string
  targetLanguage: string
  hash?: string
  format: string
  paragraphCount?: number
}>) {
  const user = await getAuthenticatedUser()

  for (const bookData of localBooks) {
    // Upsert book metadata
    await db.insert(books).values({
      id: bookData.id,
      title: bookData.title,
      author: bookData.author,
      language: bookData.language,
      targetLanguage: bookData.targetLanguage,
      hash: bookData.hash,
      format: bookData.format,
      paragraphCount: bookData.paragraphCount,
    }).onConflictDoNothing()

    // Resolve actual book ID (hash dedup may map to different ID)
    let serverBookId = bookData.id
    if (bookData.hash) {
      const existing = await db.select({ id: books.id })
        .from(books)
        .where(eq(books.hash, bookData.hash))
        .limit(1)
      if (existing.length > 0) {
        serverBookId = existing[0].id
      }
    }

    // Create user-book association
    await db.insert(userBooks).values({
      userId: user.id,
      bookId: serverBookId,
    }).onConflictDoNothing()
  }
}
```

**Step 2: Commit**

```bash
git add webapp/src/lib/db/actions.ts
git commit -m "feat: add ensureBooksSynced server action"
```

---

### Task 2: Call ensure-synced on library load, fix download count

**Files:**
- Modify: `webapp/src/app/library/page.tsx`

**Step 1: Import the new action**

Add `ensureBooksSynced` to the import from `@/lib/db/actions`.

**Step 2: Rewrite the sync logic in `loadBooks`**

Replace the entire sync block (lines 45-100, everything after `setIsLoading(false)`) with:

```typescript
        // Sync from server in background (guard against StrictMode double-fire)
        if (isSyncingRef.current) return;
        isSyncingRef.current = true;

        // Phase 1: Push local books to server (ensure-synced)
        const freshLocalBooks = await storageService.getAllBooks();
        const localBooksForSync = freshLocalBooks.map(b => ({
          id: b.id,
          title: b.title,
          author: b.author,
          language: b.sourceLanguage,
          targetLanguage: b.targetLanguage,
          hash: b.hash,
          format: b.format ?? 'txt',
          paragraphCount: b.paragraphCount,
        }));

        const [, serverBooks] = await Promise.all([
          ensureBooksSynced(localBooksForSync),
          getUserBooks(),
          seedDefaultBooksForUser(),
        ]);

        // Phase 2: Pull server books missing locally
        const localIds = new Set(freshLocalBooks.map(b => b.id));
        const localHashes = new Set(freshLocalBooks.map(b => b.hash).filter(Boolean));
        const missingBooks = serverBooks.filter(sb =>
          !localIds.has(sb.bookId) && (!sb.hash || !localHashes.has(sb.hash))
        );

        if (missingBooks.length === 0) return;

        let synced = 0;
        setSyncStatus(`Syncing books...`);

        for (const sb of missingBooks) {
          try {
            if (!sb.hash) continue;
            const content = await downloadBookContentFromStorage(sb.hash);
            if (!content) continue;

            const book: Book = {
              id: sb.bookId,
              title: sb.title ?? 'Untitled',
              author: sb.author ?? undefined,
              sourceLanguage: sb.language ?? 'nl',
              targetLanguage: sb.targetLanguage ?? 'en',
              createdAt: Date.now(),
              updatedAt: Date.now(),
              progress: 0,
              paragraphCount: sb.paragraphCount ?? 0,
              lastPage: sb.lastPage ?? 0,
              format: (sb.format as 'epub' | 'txt') ?? 'txt',
              coverImageUrl: sb.coverUrl ?? undefined,
            };

            await storageService.saveBook(book);
            await storageService.saveBookContent(content as BookContent);
            addBook(book);
            synced++;
            setSyncStatus(`Synced ${synced} book${synced > 1 ? 's' : ''}...`);
          } catch (err) {
            console.error(`Failed to sync book ${sb.bookId}:`, err);
          }
        }
        setSyncStatus(null);
```

Key changes:
- Reads `freshLocalBooks` before server call (not after)
- Calls `ensureBooksSynced` to push local books to server
- Counts only *successfully downloaded* books in the sync status message
- Shows progressive count ("Synced 1 book...", "Synced 2 books...") instead of upfront total

**Step 3: Commit**

```bash
git add webapp/src/app/library/page.tsx
git commit -m "feat: ensure local books are synced to server on library load"
```

---

### Task 3: Await import sync instead of fire-and-forget

**Files:**
- Modify: `webapp/src/app/library/page.tsx`

**Step 1: Make sync awaited in `handleImport`**

Replace the fire-and-forget sync block (lines 302-319) with awaited calls:

```typescript
      // Sync to server (await to ensure book is in DB)
      try {
        await syncBookToServer({
          id: book.id,
          title: book.title,
          author: book.author,
          language: book.sourceLanguage,
          targetLanguage: book.targetLanguage,
          hash: book.hash,
          format: book.format ?? 'txt',
          paragraphCount: book.paragraphCount,
        });
      } catch (err) {
        console.error('Failed to sync book to server:', err);
      }

      // Upload book content to Supabase Storage
      if (book.hash) {
        try {
          await uploadBookContentToStorage(book.hash, content);
        } catch (err) {
          console.error('Failed to upload book content to storage:', err);
        }
      }
```

Each call is in its own try/catch so failures are independent. The import still completes even if sync fails — the ensure-synced on next library load will catch it.

Cover upload stays fire-and-forget (it's cosmetic).

**Step 2: Commit**

```bash
git add webapp/src/app/library/page.tsx
git commit -m "fix: await book sync on import instead of fire-and-forget"
```

---

### Task 4: Await delete sync instead of fire-and-forget

**Files:**
- Modify: `webapp/src/app/library/page.tsx`

**Step 1: Make delete sync awaited in `handleConfirmDelete`**

Replace the current fire-and-forget calls (lines 128-143) with:

```typescript
      // Sync deletion to server
      try {
        await removeUserBook(book.id);
      } catch (err) {
        console.error('Failed to sync deletion to server:', err);
      }

      // Clean up Storage data
      if (book.hash) {
        try {
          await deleteBookStorageData(book.id, book.hash);
        } catch (err) {
          console.error('Failed to delete storage data:', err);
        }
      }

      // Dismiss default book so it doesn't reappear
      try {
        await dismissDefaultBookByBookId(book.id);
      } catch (err) {
        console.error('Failed to dismiss default book:', err);
      }
```

Same pattern — each operation in its own try/catch so they're independent, but all awaited so the user doesn't navigate away before the server reflects the change.

**Step 2: Commit**

```bash
git add webapp/src/app/library/page.tsx
git commit -m "fix: await delete sync instead of fire-and-forget"
```
