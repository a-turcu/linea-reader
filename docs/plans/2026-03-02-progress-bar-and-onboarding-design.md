# Progress Bar & Onboarding Tutorial Design

## 1. Reading Progress Bar

### Problem
The `progress` field on Book objects exists and BookCard renders it, but it's never updated — it stays at 0 forever.

### Design
- **Metric**: `currentPage / pageCount` (0-1 ratio)
- **When updated**: Alongside `lastPage` save (already debounced at 1s in Reader.tsx)
- **Storage**: Update `book.progress` in libraryStore + persist to localStorage and server
- **Display**: BookCard already renders `book.progress * 100` as a percentage bar — no UI changes needed

### Implementation
1. In Reader.tsx where `lastPage` is saved (debounced), also calculate and save `progress`
2. Update `libraryStore.updateBook()` call to include `progress` field
3. Persist to server via existing `updateReadingProgress()` action

## 2. Onboarding Tutorial

### Problem
New users have no guidance on how to use the reader controls.

### Design

#### Library Welcome Modal
- Triggers on first app visit (localStorage flag: `onboardingCompleted`)
- Brief welcome message explaining how to import a book
- "Get Started" button dismisses it

#### Reader Tooltip Tour
- Uses **react-joyride** library for tooltip positioning and overlays
- Triggers on first book open (localStorage flag: `readerTutorialCompleted`)
- 7-step sequence:
  1. **Translate banner** — "Click here to translate this page into English"
  2. **View mode toggle (V)** — "Switch between side-by-side and interlinear layouts"
  3. **Translation visibility (T)** — "Hide translations to test your comprehension"
  4. **Batch translate** — "Translate multiple pages ahead so you can read uninterrupted"
  5. **TOC sidebar (M)** — "Open the table of contents to jump between chapters"
  6. **Display settings** — "Adjust font size, line height, and font family"
  7. **Page navigation** — "Navigate with arrow keys or click these buttons"
- Styled to match DaisyUI/app theme
- "Show tutorial" button in reader for replay

#### State Management
- `localStorage` flags for tutorial completion
- No server-side state needed (tutorial is per-device)

## 3. Side-by-Side Vertical Delimiter

### Design
- Faint vertical line between source text and translation columns in PageView
- CSS-only: border or pseudo-element on the grid gap
- Subtle color: `base-content/10` or similar low-opacity divider
