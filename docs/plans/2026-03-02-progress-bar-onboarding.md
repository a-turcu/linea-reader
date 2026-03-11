# Progress Bar & Onboarding Tutorial Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the book progress bar functional (tracks reading progress) and add a first-time onboarding tutorial with tooltips in the reader view + welcome modal in the library.

**Architecture:** Progress bar is a simple fix — calculate `currentPage / pageCount` in the existing debounced save handler and persist it alongside `lastPage`. Onboarding uses react-joyride for a guided tooltip tour of reader controls, with a welcome modal in the library for first-time visitors. Tutorial state is stored in localStorage.

**Tech Stack:** React, Zustand (persist middleware), react-joyride, DaisyUI, Tailwind CSS, Vitest

---

### Task 1: Fix Progress Bar — Update progress in Reader.tsx

**Files:**
- Modify: `webapp/src/app/reader/components/Reader.tsx` (debounced save handler, ~line 511-517)
- Modify: `webapp/src/store/libraryStore.ts` (no changes needed — `updateBook` already exists)

**Step 1: Update the debounced page save to also calculate and persist progress**

In `Reader.tsx`, find the debounced save handler inside `handlePageChange`:

```typescript
// Current code:
savePageTimerRef.current = setTimeout(() => {
  storageService.updateLastPage(bookId, newPage);
  // Sync to server (fire-and-forget)
  updateReadingProgress(bookId, newPage).catch(err =>
    console.error('Failed to sync reading progress:', err)
  );
}, SAVE_PAGE_DEBOUNCE);
```

Update to also calculate and save progress:

```typescript
savePageTimerRef.current = setTimeout(() => {
  storageService.updateLastPage(bookId, newPage);
  // Calculate and persist reading progress
  const progress = pages.length > 1 ? newPage / (pages.length - 1) : 0;
  useLibraryStore.getState().updateBook(bookId, { progress, lastPage: newPage });
  // Sync to server (fire-and-forget)
  updateReadingProgress(bookId, newPage).catch(err =>
    console.error('Failed to sync reading progress:', err)
  );
}, SAVE_PAGE_DEBOUNCE);
```

Note: `pages.length - 1` because pages are 0-indexed — being on the last page (index = length-1) should show 100%.

**Step 2: Import useLibraryStore if not already imported**

Check Reader.tsx imports. Add if missing:
```typescript
import { useLibraryStore } from '@/store/libraryStore';
```

**Step 3: Verify the progress bar displays correctly**

Open the app, navigate through a book, go back to library. The progress bar on the BookCard should now reflect how far through the book you've read.

**Step 4: Commit**

```bash
git add webapp/src/app/reader/components/Reader.tsx
git commit -m "fix: update reading progress bar when navigating pages"
```

---

### Task 2: Install react-joyride

**Step 1: Install the dependency**

```bash
cd webapp && npm install react-joyride
```

**Step 2: Commit**

```bash
git add webapp/package.json webapp/package-lock.json
git commit -m "chore: add react-joyride dependency for onboarding tutorial"
```

---

### Task 3: Create Onboarding Store

**Files:**
- Create: `webapp/src/store/onboardingStore.ts`

**Step 1: Create the store**

```typescript
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface OnboardingState {
  welcomeModalSeen: boolean;
  readerTutorialSeen: boolean;
  readerTutorialRunning: boolean;

  setWelcomeModalSeen: () => void;
  setReaderTutorialSeen: () => void;
  startReaderTutorial: () => void;
  stopReaderTutorial: () => void;
  resetOnboarding: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      welcomeModalSeen: false,
      readerTutorialSeen: false,
      readerTutorialRunning: false,

      setWelcomeModalSeen: () => set({ welcomeModalSeen: true }),
      setReaderTutorialSeen: () => set({ readerTutorialSeen: true }),
      startReaderTutorial: () => set({ readerTutorialRunning: true }),
      stopReaderTutorial: () => set({ readerTutorialRunning: false, readerTutorialSeen: true }),
      resetOnboarding: () => set({ welcomeModalSeen: false, readerTutorialSeen: false, readerTutorialRunning: false }),
    }),
    {
      name: 'onboarding-storage',
      partialize: (state) => ({
        welcomeModalSeen: state.welcomeModalSeen,
        readerTutorialSeen: state.readerTutorialSeen,
      }),
    }
  )
);
```

**Step 2: Commit**

```bash
git add webapp/src/store/onboardingStore.ts
git commit -m "feat: add onboarding state store"
```

---

### Task 4: Add data-tutorial attributes to Reader controls

**Files:**
- Modify: `webapp/src/app/reader/components/ReaderHeader.tsx`
- Modify: `webapp/src/app/reader/components/PageNavigation.tsx`
- Modify: `webapp/src/app/reader/components/TranslationPrompt.tsx`

react-joyride targets elements via CSS selectors. Add `data-tutorial` attributes to key buttons so the tutorial can target them reliably.

**Step 1: Add attributes to ReaderHeader buttons**

Find each button in ReaderHeader.tsx and add a `data-tutorial` attribute:

- Menu/TOC button: `data-tutorial="toc-sidebar"`
- View mode toggle: `data-tutorial="view-mode"`
- Translation visibility toggle: `data-tutorial="translation-toggle"`
- Batch translate button: `data-tutorial="batch-translate"`
- Display settings button: `data-tutorial="display-settings"`

**Step 2: Add attributes to PageNavigation**

- The navigation bar container: `data-tutorial="page-navigation"`

**Step 3: Add attribute to TranslationPrompt**

- The translate banner/button: `data-tutorial="translate-prompt"`

**Step 4: Commit**

```bash
git add webapp/src/app/reader/components/ReaderHeader.tsx webapp/src/app/reader/components/PageNavigation.tsx webapp/src/app/reader/components/TranslationPrompt.tsx
git commit -m "feat: add data-tutorial attributes for onboarding targets"
```

---

### Task 5: Create ReaderTutorial component

**Files:**
- Create: `webapp/src/app/reader/components/ReaderTutorial.tsx`

**Step 1: Create the tutorial component**

```tsx
'use client';

import dynamic from 'next/dynamic';
import { useCallback } from 'react';
import type { CallBackProps, Step } from 'react-joyride';
import { useOnboardingStore } from '@/store/onboardingStore';

const Joyride = dynamic(() => import('react-joyride'), { ssr: false });

const TUTORIAL_STEPS: Step[] = [
  {
    target: '[data-tutorial="translate-prompt"]',
    content: 'Click here to translate this page into English. You can also translate multiple pages at once.',
    disableBeacon: true,
    placement: 'bottom',
  },
  {
    target: '[data-tutorial="view-mode"]',
    content: 'Switch between side-by-side and interlinear layouts. Interlinear places translations directly below each line.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="translation-toggle"]',
    content: 'Hide translations to test your comprehension. Hover over hidden text to peek at the translation.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="batch-translate"]',
    content: 'Translate multiple pages ahead so you can read without interruption.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="toc-sidebar"]',
    content: 'Open the table of contents to jump between chapters.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="display-settings"]',
    content: 'Adjust font size, line height, and font family to your preference.',
    disableBeacon: true,
  },
  {
    target: '[data-tutorial="page-navigation"]',
    content: 'Navigate pages with these controls, or use your keyboard arrow keys.',
    disableBeacon: true,
    placement: 'top',
  },
];

export default function ReaderTutorial() {
  const { readerTutorialRunning, stopReaderTutorial } = useOnboardingStore();

  const handleCallback = useCallback((data: CallBackProps) => {
    const { status } = data;
    if (status === 'finished' || status === 'skipped') {
      stopReaderTutorial();
    }
  }, [stopReaderTutorial]);

  if (!readerTutorialRunning) return null;

  return (
    <Joyride
      steps={TUTORIAL_STEPS}
      run={readerTutorialRunning}
      continuous
      showSkipButton
      showProgress
      callback={handleCallback}
      styles={{
        options: {
          primaryColor: 'oklch(var(--p))',
          zIndex: 10000,
        },
      }}
      locale={{
        back: 'Back',
        close: 'Close',
        last: 'Done',
        next: 'Next',
        skip: 'Skip tutorial',
      }}
    />
  );
}
```

**Step 2: Commit**

```bash
git add webapp/src/app/reader/components/ReaderTutorial.tsx
git commit -m "feat: add reader tutorial component with react-joyride"
```

---

### Task 6: Integrate tutorial into Reader

**Files:**
- Modify: `webapp/src/app/reader/components/Reader.tsx`

**Step 1: Import and render ReaderTutorial**

Add import:
```typescript
import ReaderTutorial from './ReaderTutorial';
import { useOnboardingStore } from '@/store/onboardingStore';
```

**Step 2: Auto-start tutorial on first book open**

Inside Reader component, add an effect that triggers the tutorial if not yet seen:

```typescript
const { readerTutorialSeen, startReaderTutorial } = useOnboardingStore();

// Auto-start tutorial on first book open
useEffect(() => {
  if (!readerTutorialSeen) {
    // Small delay to let the page render first
    const timer = setTimeout(() => startReaderTutorial(), 500);
    return () => clearTimeout(timer);
  }
}, [readerTutorialSeen, startReaderTutorial]);
```

**Step 3: Render ReaderTutorial in the JSX**

Add `<ReaderTutorial />` inside the Reader's return JSX, near the top level (before/after the main content area).

**Step 4: Commit**

```bash
git add webapp/src/app/reader/components/Reader.tsx
git commit -m "feat: auto-start reader tutorial on first book open"
```

---

### Task 7: Add "Show Tutorial" button to ReaderHeader

**Files:**
- Modify: `webapp/src/app/reader/components/ReaderHeader.tsx`

**Step 1: Add a tutorial replay button**

Import the onboarding store and add a button (e.g., a `HelpCircle` or `GraduationCap` icon from lucide-react) in the header's right section:

```tsx
import { useOnboardingStore } from '@/store/onboardingStore';
import { HelpCircle } from 'lucide-react';

// Inside the component:
const { startReaderTutorial } = useOnboardingStore();

// In the JSX, add button near other right-side controls:
<button
  className="btn btn-ghost btn-sm btn-square"
  onClick={startReaderTutorial}
  title="Show tutorial"
>
  <HelpCircle size={18} />
</button>
```

**Step 2: Commit**

```bash
git add webapp/src/app/reader/components/ReaderHeader.tsx
git commit -m "feat: add tutorial replay button to reader header"
```

---

### Task 8: Create Library Welcome Modal

**Files:**
- Create: `webapp/src/app/library/components/WelcomeModal.tsx`

**Step 1: Create the welcome modal component**

```tsx
'use client';

import { useOnboardingStore } from '@/store/onboardingStore';

export default function WelcomeModal() {
  const { welcomeModalSeen, setWelcomeModalSeen } = useOnboardingStore();

  if (welcomeModalSeen) return null;

  return (
    <dialog className="modal modal-open">
      <div className="modal-box max-w-md">
        <h3 className="font-bold text-lg">Welcome to Interlinear Reader</h3>
        <p className="py-4 text-base-content/80">
          Import an EPUB or text file to start reading in a foreign language with
          translations displayed alongside the original text.
        </p>
        <p className="text-base-content/60 text-sm">
          Once you open a book, a short tutorial will guide you through the reader controls.
        </p>
        <div className="modal-action">
          <button
            className="btn btn-primary"
            onClick={setWelcomeModalSeen}
          >
            Get Started
          </button>
        </div>
      </div>
      <div className="modal-backdrop" onClick={setWelcomeModalSeen}>
        <button className="cursor-default">close</button>
      </div>
    </dialog>
  );
}
```

**Step 2: Commit**

```bash
git add webapp/src/app/library/components/WelcomeModal.tsx
git commit -m "feat: add welcome modal for first-time library visitors"
```

---

### Task 9: Integrate Welcome Modal into Library page

**Files:**
- Modify: `webapp/src/app/library/page.tsx` (or the library layout)

**Step 1: Import and render the WelcomeModal**

Add at the end of the library page JSX:
```tsx
import WelcomeModal from './components/WelcomeModal';

// In the JSX:
<WelcomeModal />
```

**Step 2: Verify end-to-end flow**

1. Clear localStorage (`onboarding-storage` key) to simulate first visit
2. Open the app — welcome modal should appear in library
3. Click "Get Started" — modal dismisses
4. Open a book — tooltip tutorial should auto-start
5. Step through all 7 tooltips
6. Return to library — no modal
7. Reopen book — no tutorial
8. Click help button in reader header — tutorial replays

**Step 3: Commit**

```bash
git add webapp/src/app/library/page.tsx
git commit -m "feat: show welcome modal on first library visit"
```

---

### Task 10: Final polish and commit

**Step 1: Verify auto-hide behavior**

The reader header and footer auto-hide on mouse inactivity. Ensure the tutorial:
- Forces the header/footer to stay visible while running (may need to disable auto-hide during tutorial)
- If a target element is hidden, the tooltip gracefully handles it

Check `useAutoHide.ts` — if the tutorial is running, the bars should stay visible. Add a check:

```typescript
// In the auto-hide logic, if tutorial is running, keep bars visible
const { readerTutorialRunning } = useOnboardingStore();
// Skip hiding if tutorial is running
```

**Step 2: Test all flows and fix any issues**

**Step 3: Final commit**

```bash
git add -A
git commit -m "feat: polish onboarding tutorial behavior with auto-hide"
```
