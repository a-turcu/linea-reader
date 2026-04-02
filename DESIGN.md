# DESIGN.md — Linea Design System

> **The app disappears. The book remains.**

## Aesthetic

**Literary minimalist.** Linea should feel like a premium reading app that happens to teach you a language — not an edtech tool that happens to have text. The first 3 seconds: *this is a serious reading tool for serious readers.*

Competitors (Readlang, LingQ, Beelinguapp) all look interchangeable — swap the logos and you can't tell them apart. They design for "language learner" instead of "reader." Linea's positioning is the gap: a reading experience with language support, not a language app with text.

**References:** Kindle, Readwise Reader, Granta, The Paris Review.

## Design Principles

1. **The app disappears. The book remains.** — Chrome auto-hides. The reader loads with minimal visible UI. You are here to read, not to navigate.
2. **Literary, not edtech.** — No gamification, no streak counters, no progress dashboards. The reading surface is the product.
3. **Warm restraint.** — Burnt sienna is used sparingly for interactive elements only. The warm palette does the heavy lifting. Color is earned, never decorative.
4. **Typography as the only hierarchy.** — No cards, shadows, or pill badges for structure. Only type (weight, size, italic, opacity) and space create hierarchy.
5. **Subtraction default.** — If a UI element doesn't earn its pixels, cut it.

## Logo

**Mark:** Serif "Li" lettermark on dark rounded square.

- Uppercase "L" + lowercase "i" in Literata, off-white (`#EDE8E0`) on warm near-black (`#1C1917`)
- Dot of "i" in burnt sienna (`#C4611F`)
- Thin sienna underline beneath both letters — represents "linea" (Italian for "line")
- Letters are naturally spaced, NOT a ligature
- Two sienna accents (dot above + line below) frame the letterforms with vertical symmetry

**Wordmark:** "Linea" in Literata Regular. Tagline "Subtitles for reading" in Geist Regular.

See `notes/logo-spec.md` for generation prompt, color spec, and Figma recreation instructions.

## Typography

Three fonts, all already loaded in the app. Zero new font loads.

| Role | Font | Weight | Size | Notes |
|------|------|--------|------|-------|
| Body / reading | Literata | 400 | 18px | 1.75 line-height, max 65ch measure |
| Translation | Literata Italic | 400 | 17px | 85% opacity, warm mid-grey color |
| Display / hero | Literata | 400 | 48px | -0.01em letter-spacing |
| UI / labels / nav | Geist | 400–500 | 13–15px | Clean, modern, not overused |
| Section labels | Geist | 500 | 11–12px | Uppercase, 0.08–0.12em tracking |
| Definitions / data | Geist Mono | 400 | 14px | Semantic shift: "reference material" |

**Dropped fonts:** Inter and Sora are no longer part of the design system. Remove from font loading.

**Hierarchy is type-only:** weight, size, italic, and opacity differentiate content levels. No card chrome, colored backgrounds, or decorative elements for structure.

## Color

### Light Mode

| Role | Hex | CSS Variable | Usage |
|------|-----|-------------|-------|
| Background | `#F5F1EB` | `--bg` | Page background — warm off-white, aged paper |
| Surface | `#EDE8E0` | `--surface` | Cards, popups, elevated elements |
| Primary text | `#1C1917` | `--text-primary` | Body text — warm near-black |
| Secondary text | `#6B6560` | `--text-secondary` | Translations, supporting text |
| Accent | `#C4611F` | `--accent` | Interactive elements only — burnt sienna |
| Highlight | `#C4611F20` | `--accent-highlight` | Word hover highlight (sienna at 12%) |
| Muted | `#A89E96` | `--muted` | Timestamps, meta text, disabled states |
| Border | `#D6D0C8` | `--border` | Subtle dividers and outlines |

### Dark Mode

| Role | Hex | CSS Variable | Usage |
|------|-----|-------------|-------|
| Background | `#151311` | `--bg` | Near-black, warm undertone |
| Surface | `#1E1B18` | `--surface` | Elevated elements |
| Primary text | `#EDE8E0` | `--text-primary` | Warm white |
| Secondary text | `#7A7068` | `--text-secondary` | Translations, supporting text |
| Accent | `#D4722A` | `--accent` | Brighter sienna for dark backgrounds |
| Highlight | `#D4722A25` | `--accent-highlight` | Word hover highlight |
| Muted | `#5C5550` | `--muted` | Meta text, disabled states |
| Border | `#2E2A26` | `--border` | Subtle dividers |

**Accent usage rules:**
- Sienna is for interactive elements: links, buttons, hover states, the active word
- Never use sienna as decoration or background fill
- No blue, green, or purple in the palette — warm neutrals only

## Spacing

8px base unit. All spacing values are multiples.

| Token | Value | Usage |
|-------|-------|-------|
| `sp-1` | 8px | Tight gaps, inline spacing |
| `sp-2` | 16px | Default element gap |
| `sp-3` | 24px | Paragraph spacing, section padding |
| `sp-4` | 32px | Container padding |
| `sp-6` | 48px | Side-by-side gutter, large gaps |
| `sp-8` | 64px | Section separation |
| `sp-10` | 80px | Top padding in reader, page margins |

**Reader-specific:**
- Line measure: 60–68ch max
- Side-by-side gutter: 48px with 1px rule between columns
- Reader top padding: 80px (generous, gives the text breathing room)

## Layout

**Reader:** Full-bleed reading surface with auto-hiding chrome. Header and footer appear on mouse hover near edges. No persistent navigation while reading.

**Grid:** Constrained line lengths, generous gutters, strong vertical rhythm. Content is never wider than 65ch for reading comfort.

**Side-by-side:** Source text (left) and translation (right) separated by a 1px vertical rule in `--border` color, with 48px gutter.

## Motion

**Minimal-functional.** Only transitions that aid comprehension:
- Theme transition: 300ms on background/color
- Button/link hover: 150ms
- Chrome auto-hide: fade in/out
- Page transitions: subtle, fast

**No decorative motion.** No bounces, no parallax, no scroll-linked animations.

Respect `prefers-reduced-motion` (already implemented).

## Components

### Buttons

Three tiers:

| Type | Background | Text | Border | Use |
|------|-----------|------|--------|-----|
| Primary | `--accent` | white | none | Main actions: Translate, Import |
| Secondary | `--surface` | `--text-primary` | `--border` | Secondary actions: Export, Settings |
| Ghost | transparent | `--text-secondary` | none | Cancel, Skip, tertiary actions |

All buttons: Geist 14px/500, 10px 20px padding, 6px border-radius.
Small variant: 12px, 6px 12px padding.

### Badges

- Accent badge: sienna text on sienna-highlight background (e.g., "Pro")
- Neutral badge: secondary text on surface background (e.g., "Free")
- Dark badge: off-white text on near-black background (e.g., language labels)

Geist 11px/600, uppercase, 0.06em tracking, 4px border-radius.

### Definition Popup

- Surface background with border
- Word in Literata 20px/500
- Part of speech in Geist Mono 12px, accent color
- Definition in Geist 14px, secondary color
- Example in Literata Italic 14px, muted color
- 8px border-radius, `sp-3` padding

### Word Highlighting

- Hover state: `--accent-highlight` background (sienna at 12%), 2px border-radius
- Active/selected state: `--accent` background with `--bg` text color

## Anti-Patterns

Things Linea does NOT do:

- No gamification (streaks, coins, XP, levels)
- No progress dashboards or statistics views
- No card grids for content browsing
- No icons in colored circles
- No purple, blue, or green anywhere
- No gradients for decoration
- No emoji as UI elements
- No "Welcome to Linea" or "Unlock the power of..." copy
- No shadows for depth (use surface color and borders instead)

## Preview

Open `notes/design-preview.html` in a browser to see the full design system rendered with live fonts, both light and dark mode.
