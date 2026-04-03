# Linea Logo — Final Specification

## Selected Design: Logo D ("Li" with sienna dot + underline)

Reference file: `logos/logo_d.png`

---

## Image Generation Prompt

> A minimalist app icon logo design for a language learning reading app called "Linea" (Italian for "line"). The icon is a rounded-corner square with a dark warm background color (#1C1917, near-black with warm brown undertone). In the center, an uppercase serif "L" and a lowercase serif "i" in off-white (#EDE8E0), set in **Literata** — a transitional serif typeface designed for screen reading. The two letters are NOT connected as a ligature — they are naturally spaced as separate letterforms with comfortable kerning, like two letters from a beautifully typeset word. The dot (tittle) of the "i" is rendered in burnt sienna/terracotta (#C4611F) — a warm color accent. Beneath both letters, a thin horizontal line in the same burnt sienna/terracotta (#C4611F) acts as a shared underline, extending from just before the L to just past the i. This underline represents "linea" (Italian for "line") and visually unifies the two letters without needing a typographic connection. The underline is thin but clearly visible, approximately 2px weight at icon size. The two sienna elements — the dot above and the line below — create a balanced vertical symmetry of warm accents framing the off-white letterforms. No gradients, no shadows, no 3D effects. Flat design, two colors (off-white + sienna) on dark warm background. The feel is: a bespoke publisher's mark, literary and refined, with a meaningful accent that ties to the brand name. Clean vector style. Shown at app icon size on a pure white background.

**Model used:** Nano Banana 2

---

## Color Specification

| Element          | Color Name       | Hex       | Usage                              |
|------------------|------------------|-----------|-------------------------------------|
| Background       | Warm near-black  | `#1C1917` | Rounded-corner square fill          |
| Letterforms      | Warm off-white   | `#EDE8E0` | "L" and "i" body + "i" stem        |
| Dot of "i"       | Burnt sienna     | `#C4611F` | Tittle (dot) of lowercase "i"       |
| Underline        | Burnt sienna     | `#C4611F` | Horizontal line beneath both letters|

These colors map directly to the Linea design system:
- `#1C1917` = dark mode background
- `#EDE8E0` = primary text (light mode) / primary text (dark mode)
- `#C4611F` = brand accent color

---

## Typography

**Font:** Literata (Google Fonts — already loaded in the app)

- "L" — uppercase, Regular or Medium weight
- "i" — lowercase, Regular or Medium weight
- The letters are NOT a ligature — natural word spacing with comfortable kerning

Literata was chosen because it is the app's reading font. The logo IS the reading experience distilled into a mark.

---

## Figma Recreation Instructions

### 1. Set Up the Canvas

1. Create a new frame: **1024 × 1024 px** (standard app icon size)
2. Set background to transparent (the icon sits on white for export)

### 2. Create the Rounded Square

1. Draw a **rectangle** filling the frame (1024 × 1024 px)
2. Set **corner radius: 224 px** (~22% of width — iOS app icon standard)
3. Set **fill: `#1C1917`**
4. No stroke, no shadow, no effects

### 3. Set the Letterforms

1. Install **Literata** from Google Fonts if not already available
2. Create a text layer: type **`Li`** (uppercase L, lowercase i)
3. Set font: **Literata**, weight **Regular** (or Medium if Regular feels too light)
4. Set font size: **~480 px** (adjust so the letters feel centered with breathing room — the cap height of "L" should be roughly 40-45% of the icon height)
5. Set text color: **`#EDE8E0`**
6. Center horizontally in the square
7. Position vertically slightly above true center (to leave room for the underline beneath — the optical center should account for the underline as part of the total composition)
8. Adjust **letter-spacing/tracking** if needed — the L and i should feel like they belong to the same word, not pushed apart or squeezed together

### 4. Replace the "i" Dot

1. The default Literata "i" dot will be off-white (`#EDE8E0`). You need to make it sienna.
2. **Method A — Overlay circle (recommended):**
   - Place a **circle** over the existing dot of the "i"
   - Match the size of the default dot (roughly 48-56 px diameter at 480pt font size)
   - Fill: **`#C4611F`**
   - Position it precisely centered over the original dot
   - The circle should be perfectly round (equal width and height)
3. **Method B — Outlined text:**
   - Convert the text to outlines (Type → Flatten / Create Outlines)
   - Select the dot path and change its fill to `#C4611F`
   - This is more precise but makes the text non-editable

### 5. Add the Underline

1. Draw a **rectangle** (not a line — rectangles give more control)
2. **Width:** Extend from ~24 px before the left serif of the "L" to ~24 px past the right edge of the "i" (the underline is slightly wider than the letter pair, creating a subtle pedestal effect)
3. **Height:** ~8 px (at 1024px icon size — this scales to ~2px at typical app icon display size)
4. **Fill:** `#C4611F`
5. **Vertical position:** Place it below the baseline of the letters with a gap roughly equal to the underline's height (8 px gap). The underline should feel connected to the text but not touching it.
6. No rounded corners on the underline — clean, sharp edges

### 6. Final Alignment Check

1. Select the text layer + dot overlay + underline
2. Group them
3. Center the group both horizontally and vertically within the rounded square
4. Nudge the group up by ~16-24 px from true center — the underline adds visual weight to the bottom, so shifting up slightly creates better optical balance
5. Verify: the sienna dot and sienna underline should feel like they "frame" the off-white letters — symmetrical accent above and below

### 7. Export Sizes

| Size        | Use Case                        |
|-------------|----------------------------------|
| 1024 × 1024 | App Store / master asset         |
| 512 × 512   | Web / large display              |
| 192 × 192   | Android / PWA                    |
| 180 × 180   | Apple touch icon                 |
| 32 × 32     | Favicon (browser tab)            |
| 16 × 16     | Favicon (smallest)               |

**Export format:** PNG with transparency for all sizes. Also export SVG of the vector version for web use.

**Favicon note:** At 16-32px, the underline and dot will merge into the letterforms. This is acceptable — the mark still reads as a warm "Li" at that scale. Consider a simplified favicon variant (just the "Li" without underline) if the small size looks muddy.

---

## Design Rationale

- **"Li" not "L"**: Avoids confusion with Linga (competitor) which uses a single "L" monogram
- **Sienna dot**: Semantic layers — period (reading), annotation marker, brand accent
- **Sienna underline**: "Linea" means "line" in Italian — the underline IS the brand name
- **Two accents framing the letters**: Vertical symmetry creates visual balance and a sense of containment
- **Literata font**: The reading font IS the brand font — maximum consistency with the product experience
- **Dark background**: Gravitas, sophistication — a publisher's mark, not a startup logo
