# Theme System Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add dark/light/system theme toggle with improved dark theme colors for reading comfort.

**Architecture:** Use DaisyUI 5's `@plugin "daisyui/theme"` CSS blocks to define a custom soft-dark theme and use the built-in light theme. A client-side ThemeProvider component reads the settings store and applies `data-theme` on `<html>`. For `system` mode, a `matchMedia` listener auto-switches. The existing `dark:` Tailwind variants in a few files need updating to use DaisyUI semantic tokens instead.

**Tech Stack:** DaisyUI 5 themes, Tailwind v4, Zustand (existing settings store), Next.js app router

---

### Task 1: Configure DaisyUI themes in CSS

**Files:**
- Modify: `webapp/src/app/globals.css`

**Step 1: Replace globals.css with DaisyUI theme configuration**

Replace the entire file with:

```css
@import "tailwindcss";
@plugin "daisyui" {
  themes: light --default, dark --prefersdark;
}

/* Custom soft-dark theme — overrides DaisyUI dark defaults */
@plugin "daisyui/theme" {
  name: "dark";
  color-scheme: dark;

  --color-base-100: oklch(20% 0.02 260);
  --color-base-200: oklch(17% 0.02 260);
  --color-base-300: oklch(24% 0.02 260);
  --color-base-content: oklch(90% 0.01 260);
  --color-primary: oklch(65% 0.22 270);
  --color-primary-content: oklch(98% 0.01 270);
  --color-secondary: oklch(60% 0.18 300);
  --color-secondary-content: oklch(98% 0.01 300);
  --color-accent: oklch(65% 0.2 180);
  --color-accent-content: oklch(98% 0.01 180);
  --color-neutral: oklch(35% 0.02 260);
  --color-neutral-content: oklch(90% 0.01 260);
  --color-info: oklch(70% 0.18 230);
  --color-info-content: oklch(98% 0.01 230);
  --color-success: oklch(65% 0.2 150);
  --color-success-content: oklch(98% 0.01 150);
  --color-warning: oklch(80% 0.18 85);
  --color-warning-content: oklch(20% 0.05 85);
  --color-error: oklch(65% 0.25 25);
  --color-error-content: oklch(98% 0.01 25);
}

@theme inline {
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

body {
  font-family: Arial, Helvetica, sans-serif;
}
```

This removes the old `:root` / `prefers-color-scheme` CSS variables and lets DaisyUI handle all theming via `data-theme`. The custom dark theme uses softer greys (~#1d1d2b equivalent in oklch) and softer white text (~#e0e0e0).

**Step 2: Commit**

```
feat: configure DaisyUI light and custom soft-dark themes
```

---

### Task 2: Create ThemeProvider component

**Files:**
- Create: `webapp/src/components/ThemeProvider.tsx`

**Step 1: Create the ThemeProvider**

```tsx
'use client';

import { useEffect } from 'react';
import { useSettingsStore } from '@/store/settingsStore';

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSettingsStore((s) => s.theme);

  useEffect(() => {
    const root = document.documentElement;

    function applyTheme(mode: 'light' | 'dark') {
      root.setAttribute('data-theme', mode);
    }

    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyTheme(mq.matches ? 'dark' : 'light');
      const handler = (e: MediaQueryListEvent) => applyTheme(e.matches ? 'dark' : 'light');
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    } else {
      applyTheme(theme);
    }
  }, [theme]);

  return <>{children}</>;
}
```

**Step 2: Commit**

```
feat: add ThemeProvider component for dark/light/system switching
```

---

### Task 3: Wire ThemeProvider into layout and remove hardcoded dark

**Files:**
- Modify: `webapp/src/app/layout.tsx`

**Step 1: Update layout.tsx**

- Remove `className="dark"` from `<html>` (leave just `lang="en"`)
- Add `suppressHydrationWarning` to `<html>` (since ThemeProvider modifies `data-theme` client-side)
- Wrap `{children}` with `<ThemeProvider>`
- Import ThemeProvider

The `<html>` tag becomes:
```tsx
<html lang="en" suppressHydrationWarning>
```

The body becomes:
```tsx
<body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
  <PostHogProvider>
    <ThemeProvider>
      {children}
    </ThemeProvider>
  </PostHogProvider>
</body>
```

**Step 2: Verify**

Run: `npm run dev` and check the app loads. It should default to system theme. Toggle system dark/light in OS to verify switching works.

**Step 3: Commit**

```
feat: wire ThemeProvider into layout, remove hardcoded dark mode
```

---

### Task 4: Replace `dark:` Tailwind variants with DaisyUI-compatible approach

**Files:**
- Modify: `webapp/src/lib/alignmentUtils.ts` (lines 25, 27)
- Modify: `webapp/src/app/reader/components/AlignedSentence.tsx` (lines 168, 224)
- Modify: `webapp/src/app/reader/components/InterlinearSentence.tsx` (lines 275, 322)
- Modify: `webapp/src/app/reader/components/T4TOverlay.tsx` (lines 121, 131, 155, 161)

DaisyUI themes use `data-theme` not the `dark` class, so Tailwind's `dark:` variant won't trigger. Two approaches:

**Option A (simpler):** Use single colors that work on both light and dark backgrounds. The alignment highlights (purple/yellow with transparency) already work fine on any background because they use alpha transparency. Remove the `dark:` variants and keep just the light-mode colors, which will look correct on both.

**Option B:** Use DaisyUI semantic tokens where possible.

**Step 1: Update alignmentUtils.ts**

Replace the highlight classes:
```typescript
case 'strong':
  return 'bg-purple-400/40 rounded-sm';  // Works on both light and dark
case 'weak':
  return 'bg-yellow-300/40 rounded-sm';  // Works on both light and dark
```

**Step 2: Update AlignedSentence.tsx and InterlinearSentence.tsx**

Replace all instances of:
```
'hover:bg-gray-400/50 dark:hover:bg-gray-500/50 rounded-sm'
```
with:
```
'hover:bg-base-content/10 rounded-sm'
```

This uses DaisyUI's semantic `base-content` which automatically adapts to the current theme.

**Step 3: Update T4TOverlay.tsx**

Replace:
```
'underline decoration-2 decoration-purple-400/80 dark:decoration-purple-500/90'
```
with:
```
'underline decoration-2 decoration-purple-400/80'
```

Replace:
```
'text-base-content/50 dark:text-base-content/40'
```
with:
```
'text-base-content/45'
```

**Step 4: Verify**

Toggle between light and dark themes. Check that:
- Alignment highlights (purple/yellow) are visible in both themes
- Hover states on words work in both themes
- T4T overlay text and underlines are visible in both themes

**Step 5: Commit**

```
fix: replace dark: variants with theme-agnostic styles
```

---

### Task 5: Add theme toggle to settings panel

**Files:**
- Modify: `webapp/src/components/FontSettingsPanel.tsx`

**Step 1: Add theme toggle UI**

- Import `useSettingsStore` theme and setTheme (already partially imported)
- Add `Moon`, `Sun`, `Monitor` icons from lucide-react
- Rename the panel heading from "Text Settings" to "Display Settings"
- Add a "Theme" section above the "Font Family" section with 3 icon buttons (sun/moon/monitor) using the same styling pattern as the font family buttons

```tsx
// Add to imports
import { Moon, Sun, Monitor } from 'lucide-react';

// Add to destructured store values
const { fontSize, fontFamily, theme, setFontSize, setFontFamily, setTheme } = useSettingsStore();

// Theme options config
const themeOptions = [
  { value: 'light' as const, label: 'Light', Icon: Sun },
  { value: 'dark' as const, label: 'Dark', Icon: Moon },
  { value: 'system' as const, label: 'System', Icon: Monitor },
];
```

Add the theme section JSX before the Font Family section:

```tsx
{/* Theme Selection */}
<div className="mb-4">
  <label className="text-xs text-base-content/70 mb-2 block">Theme</label>
  <div className="flex gap-1">
    {themeOptions.map(({ value, label, Icon }) => (
      <button
        key={value}
        onClick={() => setTheme(value)}
        className={`flex-1 px-2 py-2 text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
          theme === value
            ? 'bg-primary text-primary-content'
            : 'bg-base-200 hover:bg-base-300'
        }`}
      >
        <Icon className="w-3.5 h-3.5" />
        {label}
      </button>
    ))}
  </div>
</div>
```

**Step 2: Update the header tooltip in ReaderHeader.tsx**

Change:
```
title="Text settings"
```
to:
```
title="Display settings"
```

**Step 3: Verify**

- Open settings panel — should show "Display Settings" heading
- Theme buttons (Light / Dark / System) should appear at top
- Clicking each should immediately switch the theme
- Active button should be highlighted with primary color
- Font family and font size controls should still work

**Step 4: Commit**

```
feat: add theme toggle to display settings panel
```

---

### Task 6: Handle flash of unstyled content (FOUC) on page load

**Files:**
- Modify: `webapp/src/app/layout.tsx`

**Step 1: Add inline script to prevent theme flash**

Before the ThemeProvider hydrates, the page may briefly flash the default light theme. Add a small inline script in `<head>` to read the persisted theme from localStorage and apply `data-theme` immediately.

Add a `<script>` tag inside `<head>` (or before `</head>` using Next.js `<Script>` with `strategy="beforeInteractive"`):

```tsx
<html lang="en" suppressHydrationWarning>
  <head>
    <script dangerouslySetInnerHTML={{ __html: `
      (function() {
        try {
          var stored = JSON.parse(localStorage.getItem('settings-storage') || '{}');
          var theme = (stored.state && stored.state.theme) || 'system';
          if (theme === 'system') {
            theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
          }
          document.documentElement.setAttribute('data-theme', theme);
        } catch(e) {}
      })();
    `}} />
  </head>
  ...
```

**Step 2: Verify**

Hard-refresh the page with dark theme selected. There should be no white flash before the dark theme applies.

**Step 3: Commit**

```
fix: prevent theme flash on page load with inline script
```
