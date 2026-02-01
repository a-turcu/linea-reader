# Fast-Clicking Through Untranslated Pages - Solution Options

## The Problem

Currently, 3 pages are translated at a time (current + 2 ahead). When a user clicks rapidly through untranslated pages, this sends many translation requests that pile up. Each request takes significant time to execute (LLM call + alignment), causing:

1. High latency before user sees translations
2. Wasted API calls for pages user has already navigated past
3. Server load from concurrent requests
4. Poor user experience

---

## Option A: Request Cancellation with AbortController ⭐ RECOMMENDED

**Concept**: Cancel in-flight translation requests when the user navigates away from those pages.

**How it works**:
1. Store an `AbortController` for each page translation request
2. On page change, check which pages are no longer in the "view window" (current page ± preload range)
3. Abort requests for pages outside the window
4. Handle abort errors gracefully (don't show error UI)

**Implementation**:
```typescript
// In Reader.tsx
const abortControllers = useRef<Map<number, AbortController>>(new Map());

const cancelOutOfRangeRequests = (currentPage: number) => {
  for (const [pageIdx, controller] of abortControllers.current) {
    if (pageIdx < currentPage || pageIdx > currentPage + PRELOAD_AHEAD) {
      controller.abort();
      abortControllers.current.delete(pageIdx);
      // Reset page state from 'loading' to 'untranslated'
      setPageTranslationStates(prev => {
        const next = new Map(prev);
        if (next.get(pageIdx) === 'loading') {
          next.set(pageIdx, 'untranslated');
        }
        return next;
      });
    }
  }
};

// Pass signal to fetch
const translatePageContent = async (pageIndex: number) => {
  const controller = new AbortController();
  abortControllers.current.set(pageIndex, controller);

  try {
    const results = await translatePage(paragraphs, sourceLang, targetLang, {
      signal: controller.signal
    });
    // ... handle results
  } catch (error) {
    if (error.name === 'AbortError') {
      // Request was cancelled, this is expected - don't show error
      return;
    }
    throw error;
  } finally {
    abortControllers.current.delete(pageIndex);
  }
};
```

**Pros**:
- Fastest time-to-content for the page user is actually viewing
- Minimal code changes
- Reduces wasted API calls
- Works well with existing preload logic

**Cons**:
- If user navigates back, needs to re-request cancelled translations
- Server may have already done work before receiving abort

---

## Option B: Debounce Page Changes

**Concept**: Wait a short period (e.g., 300ms) after page navigation before triggering translations.

**How it works**:
1. User navigates to a page
2. Start a 300ms timer
3. If user navigates again before timer expires, reset timer
4. Only trigger translation once timer completes

**Implementation**:
```typescript
const translateDebounceRef = useRef<NodeJS.Timeout | null>(null);

const handlePageChangeWithDebounce = (newPage: number) => {
  setCurrentPage(newPage);

  if (translateDebounceRef.current) {
    clearTimeout(translateDebounceRef.current);
  }

  translateDebounceRef.current = setTimeout(() => {
    const pagesToLoad = getPreloadPages(pages, newPage, PRELOAD_AHEAD);
    for (const pageIdx of pagesToLoad) {
      if (pageTranslationStates.get(pageIdx) !== 'translated') {
        translatePageContent(pageIdx);
      }
    }
  }, 300);
};
```

**Pros**:
- Simple implementation
- Prevents rapid-fire requests entirely
- No partial/cancelled work on server

**Cons**:
- 300ms delay before ANY translation starts (even for single page turn)
- Feels sluggish compared to instant feedback
- Not ideal for users who navigate slowly (they still wait 300ms)

---

## Option C: Translation Queue with Priority

**Concept**: Queue all translation requests and process them by priority, with current page having highest priority.

**How it works**:
1. All translation requests go into a queue
2. Current page has priority 1, next page has priority 2, etc.
3. When page changes, re-sort queue by new priorities
4. Cancel/remove low-priority items when queue gets too large
5. Process queue with configurable concurrency (e.g., 2 concurrent requests)

**Implementation**:
```typescript
interface TranslationJob {
  pageIndex: number;
  priority: number;
  status: 'pending' | 'running' | 'completed';
  abortController?: AbortController;
}

class TranslationQueue {
  private queue: TranslationJob[] = [];
  private maxConcurrent = 2;
  private maxQueueSize = 5;

  enqueue(pageIndex: number, priority: number) {
    // Remove if already in queue
    this.queue = this.queue.filter(j => j.pageIndex !== pageIndex);

    // Add with new priority
    this.queue.push({ pageIndex, priority, status: 'pending' });

    // Sort by priority
    this.queue.sort((a, b) => a.priority - b.priority);

    // Trim queue to max size
    while (this.queue.length > this.maxQueueSize) {
      const removed = this.queue.pop();
      if (removed?.abortController) {
        removed.abortController.abort();
      }
    }

    this.processQueue();
  }

  updatePriorities(currentPage: number) {
    for (const job of this.queue) {
      job.priority = Math.abs(job.pageIndex - currentPage);
    }
    this.queue.sort((a, b) => a.priority - b.priority);

    // Cancel jobs that are now too far away
    this.queue = this.queue.filter(job => {
      if (job.priority > this.maxQueueSize && job.status === 'running') {
        job.abortController?.abort();
        return false;
      }
      return job.priority <= this.maxQueueSize;
    });
  }

  private async processQueue() {
    const running = this.queue.filter(j => j.status === 'running').length;
    const pending = this.queue.filter(j => j.status === 'pending');

    for (let i = 0; i < Math.min(this.maxConcurrent - running, pending.length); i++) {
      this.runJob(pending[i]);
    }
  }

  private async runJob(job: TranslationJob) {
    job.status = 'running';
    job.abortController = new AbortController();

    try {
      await translatePageContent(job.pageIndex, job.abortController.signal);
      job.status = 'completed';
    } catch (error) {
      if (error.name !== 'AbortError') {
        throw error;
      }
    }

    this.processQueue();
  }
}
```

**Pros**:
- Most control over translation behavior
- Can limit concurrent requests to reduce server load
- Automatic priority management

**Cons**:
- Most complex implementation
- More state to manage
- May be overkill for the problem

---

## Option D: User-Controlled Batch Translation

**Concept**: Remove automatic translation entirely. User explicitly chooses how much to translate upfront.

**How it works**:
1. When book opens, show "Translate" button instead of auto-translating
2. User clicks to open Translation Modal
3. Modal shows options: "Next 5 pages", "Next 25 pages", "Pages 1-50", etc.
4. User sees preview: word count, estimated time
5. User confirms, translations happen in batch
6. Progress bar shows completion

**Implementation**:
```typescript
// TranslationModal.tsx
interface TranslationModalProps {
  currentPage: number;
  totalPages: number;
  onTranslate: (fromPage: number, toPage: number) => Promise<void>;
}

const TranslationModal: React.FC<TranslationModalProps> = ({
  currentPage,
  totalPages,
  onTranslate
}) => {
  const [toPage, setToPage] = useState(Math.min(currentPage + 10, totalPages));
  const [progress, setProgress] = useState(0);
  const [isTranslating, setIsTranslating] = useState(false);

  const wordCount = useMemo(() =>
    calculateWordCount(currentPage, toPage), [currentPage, toPage]
  );

  return (
    <dialog className="modal">
      <div className="modal-box">
        <h3>Translate Pages</h3>

        <div className="form-control">
          <label>Translate from page {currentPage} to:</label>
          <input
            type="range"
            min={currentPage}
            max={totalPages}
            value={toPage}
            onChange={e => setToPage(Number(e.target.value))}
          />
          <span>Page {toPage}</span>
        </div>

        <div className="stats">
          <div>Pages: {toPage - currentPage + 1}</div>
          <div>Words: ~{wordCount.toLocaleString()}</div>
          <div>Estimated reading time: ~{Math.ceil(wordCount / 200)} min</div>
        </div>

        {isTranslating && (
          <progress value={progress} max={100} className="w-full" />
        )}

        <div className="modal-action">
          <button onClick={() => onClose()}>Cancel</button>
          <button
            onClick={() => handleTranslate()}
            disabled={isTranslating}
            className="btn btn-primary"
          >
            Translate
          </button>
        </div>
      </div>
    </dialog>
  );
};
```

**Pros**:
- No race conditions - explicit user action
- Best for offline use - translate ahead before losing connection
- Cost visibility - users see what they're requesting
- Can batch multiple pages into fewer API requests
- User has full control

**Cons**:
- Requires user action (extra click)
- No instant translation on page open
- May feel less "magical" than auto-translate

---

## Option E: Hybrid Approach (CHOSEN)

**Concept**: Combine Option A (request cancellation) with Option D (user-controlled batches).

**How it works**:
1. Keep existing auto-translate with 3-page preload
2. Add AbortController to cancel out-of-range requests when clicking fast
3. Add Translation Modal for explicit batch translation
4. Show progress indicator for how much is translated
5. Prompt user when approaching untranslated content

**Benefits**:
- Best of both worlds
- Auto-translate works great for normal reading
- Request cancellation handles fast-clicking
- Batch translation available for offline use or bulk preparation
- User always has control when needed

**Implementation order**:
1. Add request cancellation (quick win)
2. Add Translation Modal (major feature)
3. Add progress indicator and prompts (UX polish)

---

## Comparison Table

| Criteria | Cancellation | Debounce | Queue | User-Controlled | Hybrid |
|----------|-------------|----------|-------|-----------------|--------|
| Time to first translation | Fast | Slow (300ms) | Medium | Manual | Fast |
| Handles fast clicking | Yes | Yes | Yes | Yes | Yes |
| Implementation complexity | Low | Low | High | Medium | Medium |
| User control | None | None | None | Full | Both |
| Offline preparation | No | No | No | Yes | Yes |
| API efficiency | Medium | Good | Good | Best | Good |
| UX naturalness | High | Low | Medium | Medium | High |
