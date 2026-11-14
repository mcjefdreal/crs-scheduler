---
name: CRS Scheduler
description: Schedule generator for UPD CRS — fetches class schedules, finds non-overlapping combinations, ranks by slotsLeft/demand.
colors:
  maroon: '#7B1113'
  maroon-hover: '#680E11'
  maroon-tint: '#F1E5E5'
  canvas: '#F3F4F5'
  surface: '#FFFFFF'
  surface-2: '#FAFAFA'
  ink: '#191818'
  ink-2: '#4B4A4A'
  ink-3: '#6E6B6B'
  rule: '#E3E5E7'
  rule-strong: '#C9CDD1'
  control-border: '#8A8D90'
  ok: '#1F6B45'
  warn: '#8A5A00'
  danger: '#A32626'
  info: '#2B5566'
  danger-wash: '#F7EDED'
  focus: '#191818'
typography:
  display:
    fontFamily: 'Overpass Variable, Overpass, system-ui, -apple-system, Segoe UI, sans-serif'
    fontSize: '1.25rem'
    fontWeight: 600
    lineHeight: '1.75rem'
    letterSpacing: '-0.011em'
  title:
    fontFamily: 'Overpass Variable, Overpass, system-ui, -apple-system, Segoe UI, sans-serif'
    fontSize: '1.0625rem'
    fontWeight: 600
    lineHeight: '1.5rem'
    letterSpacing: '-0.006em'
  body:
    fontFamily: 'Overpass Variable, Overpass, system-ui, -apple-system, Segoe UI, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: '1.25rem'
  label:
    fontFamily: 'Overpass Variable, Overpass, system-ui, -apple-system, Segoe UI, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 500
    lineHeight: '1rem'
    letterSpacing: '0'
    textTransform: 'none'
  meta:
    fontFamily: 'Overpass Variable, Overpass, system-ui, -apple-system, Segoe UI, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 400
    lineHeight: '1rem'
    letterSpacing: '0'
  mono:
    fontFamily: "'Overpass Mono', ui-monospace, 'SFMono-Regular', monospace"
    fontSize: '0.75rem'
    fontWeight: 500
    lineHeight: '1rem'
    fontVariantNumeric: 'tabular-nums'
  dayHeader:
    fontFamily: 'Overpass Variable, Overpass, system-ui, -apple-system, Segoe UI, sans-serif'
    fontSize: '0.6875rem'
    fontWeight: 500
    lineHeight: '0.875rem'
    letterSpacing: '0.04em'
    textTransform: 'uppercase'
rounded:
  xs: '2px'
  sm: '3px'
  md: '4px'
  lg: '6px'
spacing:
  xs: '4px'
  sm: '8px'
  md: '12px'
  lg: '16px'
  xl: '24px'
  '2xl': '32px'
components:
  button-primary:
    backgroundColor: '{colors.maroon}'
    textColor: '{colors.surface}'
    rounded: '{rounded.sm}'
    height: '36px'
    padding: '0 16px'
    typography: '{typography.body}'
  button-primary-hover:
    backgroundColor: '{colors.maroon-hover}'
  button-primary-active:
    backgroundColor: '#5A0C0F'
  button-primary-disabled:
    backgroundColor: '#E7E5E5'
    textColor: '#8A8686'
  button-secondary:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    border: '1px solid {colors.control-border}'
    rounded: '{rounded.sm}'
    height: '36px'
    padding: '0 16px'
    typography: '{typography.body}'
  button-quiet:
    backgroundColor: 'transparent'
    textColor: '{colors.ink-2}'
    rounded: '{rounded.sm}'
    padding: '0 8px'
  input:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.ink}'
    border: '1px solid {colors.control-border}'
    rounded: '{rounded.sm}'
    height: '36px'
    padding: '0 10px'
  tag:
    backgroundColor: 'transparent'
    textColor: 'currentColor'
    border: '1px solid currentColor'
    rounded: '{rounded.xs}'
    height: '20px'
    padding: '0 6px'
    typography: '{typography.label}'
  notice:
    backgroundColor: '{colors.surface}'
    borderTop: '2px solid {colors.info}'
    borderBottom: '1px solid {colors.rule}'
    padding: '12px 16px'
  dialog:
    backgroundColor: '{colors.surface}'
    border: '1px solid {colors.rule}'
    rounded: '{rounded.lg}'
    shadow: '0 24px 64px -16px rgb(25 24 24 / 0.24)'
  popover:
    backgroundColor: '{colors.surface}'
    border: '1px solid {colors.rule}'
    rounded: '{rounded.md}'
    shadow: '0 4px 16px rgb(25 24 24 / 0.1)'
---

# Design System: CRS Scheduler

## 1. Overview

**Creative North Star: "The Timetable"**

Grid-forward, data-dense but scannable. The schedule IS the interface — minimal chrome, maximum information. Like a train station departure board or an airline timetable: utilitarian beauty derived from clarity, not decoration. The tool gets out of the way so students can scan, compare, and decide in seconds.

This is a **product** surface through and through. Design serves the workflow: fetch courses, set constraints, generate schedules, compare results. Every pixel of ornamentation must earn its place by making schedules easier to parse. The personality is clean, fast, trustworthy — system-native in feel, predictable in behavior. No learning curve.

The system explicitly rejects SaaS marketing clichés: no gradient text, no glassmorphism, no hero sections, no side-stripe card borders, no eyebrow kickers above every section. It also rejects institutional clunk — no 2005-era university portal aesthetics, no government-table density, no beige. Apple Reminders/Calendar is the reference for platform-native familiarity: the tool should feel like it belongs, not like it was dropped in from a different universe.

**Key Characteristics:**

- Data-first hierarchy: schedule grids dominate; controls and chrome recede
- Restrained color: one accent (UPD maroon), used at ≤10% of any screen
- Signage-lineage type: Overpass for all UI and numerals, Overpass Mono for identifiers (CRNs, course codes, section codes)
- Flat at rest and on hover — depth is reserved for dialogs and popovers
- Lightweight and breathable: generous whitespace, hairlines, and tonal layering instead of cards

## 2. Colors

The palette is cool-neutral with one committed accent: deep UPD maroon. The neutrals tilt faintly cool — a 240° family with no cream — so the white timetable reads as the object on the page. The accent is used sparingly: primary actions, checked/selected controls, rank markers. Never as a data color, never as a panel wash.

### Primary

- **Maroon** (`#7B1113`, canonical `oklch(36% 0.11 18)`): Primary action fill, checked/selected control, rank marker, 1px selected rule. The only saturated color on the page. Its rarity is the point.
- **Maroon Hover** (`#680E11`): Hover fill for the primary action. Active is `#5A0C0F`.
- **Maroon Tint** (`#F1E5E5`, canonical `oklch(94% 0.015 18)`): Selected-control wash only — locked section row, selected day toggle, chosen priority. Never a panel or section background.

### Neutral

- **Canvas** (`#F3F4F5`, canonical `oklch(96% 0.002 240)`): Page background, header, control rail, toolbars. Cool off-white — not cream, not sand. Darker than the old paper so the white timetable has an object to sit on.
- **Surface** (`#FFFFFF`): The timetable canvas, inputs, dialogs, popovers. The only large white object on screen.
- **Surface 2** (`#FAFAFA`): Expanded course body and quiet wells inside the rail. One step off white, never a card fill.
- **Ink** (`#191818`, canonical `oklch(18% 0.003 20)`): Body text, headings, primary labels. ~15.8:1 on canvas — print-like, not sterile.
- **Ink 2** (`#4B4A4A`, ~8.0:1 on canvas): Secondary prose, explanations, helper text.
- **Ink 3** (`#6E6B6B`, ~4.8:1 on canvas): Metadata, labels, placeholders, disabled text. Passes for 12px.
- **Rule** (`#E3E5E7`): Hairlines between sections, rows, and table cells. A rule, not a box outline.
- **Rule Strong** (`#C9CDD1`): Decorative and hover separators only. Never a control boundary.
- **Control Border** (`#8A8D90`, 3.34:1 on white, 3.03:1 on canvas): Control boundaries — inputs, selects, checkboxes, secondary buttons. Meets the 3:1 non-text contrast floor.

### Status

Status text always sits on white or canvas, never on a status wash.

- **Ok** (`#1F6B45`, 6.4:1 on white): Success confirmations, added rows.
- **Warn** (`#8A5A00`, 5.9:1 on white): Restricted sections, soft-constraint notes, differences.
- **Danger** (`#A32626`, 7.3:1 on white): Errors, destructive actions, locked conflicts. Distinguishable from maroon.
- **Info** (`#2B5566`, 8.1:1 on white): Neutral notices and progress.
- **Danger Wash** (`#F7EDED`): Hover fill for danger-quiet actions only.

### States and Timetable

- **Row Hover** (`#F5F5F4`) and **Row Selected** (`#EDEDEC`): List and table row states. Selection also carries an 8×8 maroon marker and `aria-current`; color is never the only signal.
- **Focus** (`#191818`): 2px outline, 2px offset. Ink, not maroon — maroon is spent on actions.
- **Grid Line** (`#E3E5E7`) and **Grid Half** (`#EEF0F1`): Timetable hour and half-hour rules.
- **Block 1–6** (`bg` / `rule` / `ink` pairs in `layout.css`): Six cool data palettes for meeting blocks. No hue in the 15–45° range, no maroon family, no warm pastels.

### Named Rules

**The Ten Percent Rule.** The maroon accent occupies ≤10% of any visible surface. Never a full-width maroon banner, never a maroon background section. Its power comes from restraint — a single primary button, a checked control, a rank marker. If maroon is the dominant color on screen, you've used too much.

**The No-Cream Rule.** The page background is cool off-white (`#F3F4F5`), not warm. No `bg-yellow-50`, `bg-warm-gray`, `bg-stone-50`, `bg-amber-50`, or any tint in the 40–100° hue range. Warmth comes from the maroon accent, not from the body background.

**The 3:1 Boundary Rule.** Any control a pointer or keyboard can operate is bounded by `control-border` (`#8A8D90`), not by a hairline. `rule` and `rule-strong` are for separation and hover decoration; using them on inputs, selects, checkboxes, or secondary buttons leaves the control below the non-text contrast floor.

## 3. Typography

**Display/UI Font:** Overpass Variable (with Overpass, system-ui, -apple-system, Segoe UI fallback)
**Mono Font:** Overpass Mono (with ui-monospace, SFMono-Regular fallback)

Both faces are self-hosted through Fontsource: `@fontsource-variable/overpass` (wght 100–900 only) and `@fontsource/overpass-mono` (latin 400/500/600). No CDN request, no `cv11`/`ss01`/`ss03` feature settings, no italics.

**Character:** Overpass is a signage grotesque drawn for transit wayfinding: open counters, sturdy 400/500/600 weights, and true tabular figures (`tnum`) that keep columns of numbers aligned. It carries the generated schedule — codes, times, slots, ranks, counts, and prose — without a second voice. Overpass Mono is a true monospace with a **dotted** zero, used only in the control rail for identifiers: 5-digit CRNs, course codes, and section codes stay character-aligned and `0` never reads as `O`. Mono is a management-surface signal, not a schedule signal.

### Hierarchy

- **Display** (Semibold 600, `1.25rem`/20px, line 1.75rem, tracking -0.011em): Page and results titles.
- **Title** (Semibold 600, `1.0625rem`/17px, line 1.5rem, tracking -0.006em): Rail section titles, preview headers, dialog titles.
- **Body** (Regular 400, `0.875rem`/14px, line 1.25rem): Most UI text — section details, instructor names, controls. Max line length 65ch on prose; shorter in data-dense areas.
- **Dialog prose** (Regular 400, `0.9375rem`/15px, line 1.375rem): Long-form copy in dialogs and empty states only.
- **Label** (Medium 500, `0.75rem`/12px, line 1rem, tracking normal, **sentence case**): Field labels, section labels, column headers. Labels are structural; they never shout.
- **Meta** (Regular 400, `0.75rem`/12px, line 1rem): Secondary metadata, counts, helper text. Always `ink-3`.
- **Mono** (Medium 500, `0.75rem`/12px, line 1rem, tabular-nums): Control-rail identifiers only — CRNs, course codes, section codes.
- **Day header** (Medium 500, `0.6875rem`/11px, line 0.875rem, tracking 0.04em, uppercase): `MON`…`SAT` only. The only uppercase in the system.
- **Rank** (Medium 500, `1.5rem`/24px, line 1.75rem): The focused schedule’s `#1` marker, in tabular Overpass.

### Named Rules

**The Mono Identity Rule.** Mono is a control-surface identifier signal, not a data signal. In the control rail, CRNs, course codes, and section codes — including combined strings like `CS 133 WFX` — use Overpass Mono. The generated schedule, agenda, sections table, print output, and compare/diff views use Overpass throughout: codes at 600, CRNs at 500, everything else at 400, all tabular. Never set a clock time, slot count, rank, or percentage in mono. Mono appears only where the user is managing identifiers, never where they are reading a schedule.

**The No-Kicker Rule.** Section headers use the Label or Title style but never as a tiny uppercase eyebrow floating above body text. No uppercase beyond day-column headers; labels are structural, not decorative. One per section, never stacked.

## 4. Elevation

There is no shadow at rest and none on hover. Depth is not a state response — it is reserved for the two surfaces that genuinely float above the page: dialogs and popovers. Everything else is separated by tone (Canvas → Surface) and 1px rules. Hover is a background or rule shift, never a lift.

### Shadow Vocabulary

- **Rest** (`box-shadow: none`): Every in-page surface — rails, sections, rows, timetables, buttons, inputs.
- **Dialog** (`0 24px 64px -16px rgb(25 24 24 / 0.24)`): Native `<dialog>` only, paired with a `rgb(25 24 24 / 0.36)` backdrop. No blur.
- **Popover** (`0 4px 16px rgb(25 24 24 / 0.1)`): Timetable block popovers and menus only.
- **Focus** (`outline: 2px solid #191818; outline-offset: 2px`): Focus is an outline, not a shadow. Ink, 2px, offset 2. Never the browser default blue, never maroon.

### Named Rules

**The Flat-By-Default Rule.** Surfaces are flat at rest and stay flat on hover. A shadow appears only on a dialog or a popover. If an in-page card, row, or button has a shadow, something is wrong — it should be a rule or a background shift instead.

## 5. Components

### Buttons

- **Shape:** Radius 3 (`--radius-sm`), height 36px desktop / 44px under 1024px. Sentence-case 14/20 500; no uppercase, no tracking.
- **Primary:** Maroon fill (`#7B1113`), white text, padding 0 16px. Hover `#680E11`; active `#5A0C0F`. Disabled is explicit: `#E7E5E5` fill with `#8A8686` text, never opacity.
- **Secondary:** Transparent, 1px `control-border` (`#8A8D90`), ink text, padding 0 16px. Hover gets `row-hover` fill and an `ink-3` border; active `#E8E9EA`.
- **Quiet:** No border, `ink-2` text, padding 0 8px. Hover gets `row-hover` fill and ink text. Used for “How it works”, “Show details”, “Clear”.
- **Danger quiet:** Same geometry, danger text (`#A32626`). Hover gets `danger-wash`. Used for “Remove”, “Exclude”.
- **Focus:** 2px ink outline, offset 2. No shadow, no maroon ring.

### Surfaces

- **No cards as layout.** Rail sections are separated by a 1px `rule` and 24px vertical padding, 32px between sections. No bordered, rounded, shadowed boxes around content.
- **Canvas vs surface:** The page is `canvas` (`#F3F4F5`); the timetable is the only white object. Inputs, dialogs, and popovers are `surface`; expanded course bodies are `surface-2`.
- **Selected row:** `row-selected` background plus an 8×8 maroon square before the rank and `aria-current`. A 1px maroon rule is the maximum accent; no side stripes.
- **Hover:** Background shift or rule shift only. No lift, no shadow.
- **Dialogs:** The only floating, bordered surfaces: radius 6, 1px `rule`, `--shadow-dialog`, backdrop `rgb(25 24 24 / .36)`.

### Inputs

- **Shape:** Radius 3, white surface, 1px `control-border` (`#8A8D90`), height 36px desktop / 44px under 1024px, padding 0 10px.
- **Text:** Body style (14/20 regular), ink color. Placeholder: `ink-3`. Every field keeps a persistent visible label above it (12/16 500).
- **Hover:** Border shifts to `ink-3`. **Focus:** 2px ink outline, offset 2; border ink. State changes are instant.
- **Error:** 1px danger border plus a 12/16 danger message wired with `aria-invalid` / `aria-describedby`.
- **Disabled:** `#F1F2F3` fill, `#8A8686` text, `rule` border.
- **Select:** Same geometry with `appearance: none` and a 12px chevron at `right 10px center`, padding-right 32px.

### Tags

- **Shape:** Height 20px, padding 0 6px, radius 2, 1px `currentColor` border, 12/16 500. No fill by default, no pill.
- **Use:** `Restricted`, `12 left`, `Full`, `New`, `Gone`, `Differs`. Status color comes from `warn`, `danger`, `ok`, or `ink-3`.
- **Removable:** 16px × glyph with a 44px touch target; the label is the hit area.

### Navigation

The layout is a control rail plus a canvas: a 336px (352px at ≥1280) rail for add/courses/constraints, and a schedule canvas that owns the remaining width. Below 1024px the rail becomes three tabs — Courses, Options, Results — with a fixed 56px bottom action bar. No traditional nav bar.

- **Header:** 48px desktop / 44px mobile, canvas background, 1px bottom rule, sticky. Wordmark only: 8×8 maroon square + “CRS Scheduler” 17/24 600.
- **Rail sections:** 1px `rule` between sections, 24px padding, label + count in 12/16; counts use tabular Overpass `ink-3`. The Generate button is sticky at the rail bottom above a 1px rule.
- **Mobile tabs:** 12/16 500 with a tabular count; the selected tab carries ink text and a 2px ink bottom rule. `role="tablist"`, `aria-selected`.
- **Selected rows:** `row-selected` background plus marker — never a 3px side stripe.
- **Collapsible sections:** 16px chevron, rotates 90° in 90ms; no color transition.

### Schedule Grid (Signature Component)

The `TimelineGrid` is the visual centerpiece — a Mon–Sat grid of meeting blocks, bounded by the data (default 6:00–18:00, minimum 560px wide, horizontal scroll inside the grid below 768px).

- **Grid lines:** 1px solid `grid-line` on the hour, 1px dashed `grid-half` on the half hour, 1px `rule` between day columns. White canvas, no outer border, 1px top and bottom rule.
- **Time labels:** 11/14 tabular Overpass `ink-3`, right-aligned in a 44px sticky gutter; meridiem only at 6 AM, 12 PM, and the last label.
- **Day headers:** 32px sticky, `MON`…`SAT` 11/14 500 uppercase, 0.04em tracking, `ink-3`.
- **Meeting blocks:** Radius 3, 1px block rule, block ink, block wash; code 12/14 600, room 11/14 400, time 11/14 tabular. Lane-assigned on overlap. Hover uses `color-mix` with 4% ink and keeps the border; selected is a 2px ink outline.
- **Details:** 240px popover (radius 4, 1px rule, `--shadow-popover`) on focus or after 120ms hover; no arrow, no blur.

## 6. Do's and Don'ts

### Do:

- **Do** use maroon only for UI chrome — primary fill, checked/selected controls, rank markers. Never for data content.
- **Do** use Overpass Mono only in the control rail for CRNs, course codes, and section codes. The generated schedule, agenda, table, and compare views use tabular Overpass.
- **Do** keep surfaces flat at rest and on hover. Shadow only on dialogs and popovers.
- **Do** use the rail + canvas layout for primary content; below 1024px use tabs and the bottom action bar. Don't add a nav bar.
- **Do** use tonal layering (Canvas → Surface) to separate content areas. The background shift does the work borders used to do.
- **Do** keep body prose at 14px minimum. Labels, meta, and control-rail identifiers may be 11–12px by design.
- **Do** use the Label style (sentence case, 12/16, 500, `ink-3`) for structural labels. One per section, never stacked.

### Don't:

- **Don't** use SaaS marketing clichés — no gradient text, no glassmorphism, no hero sections, no eyebrow kickers above every section, no numbered section markers. From PRODUCT.md: "No SaaS marketing templates."
- **Don't** use side-stripe borders (`border-left` > 1px), pills, or `rounded-full`. Selected rows are background + marker + `aria-current`.
- **Don't** use warm-tinted backgrounds (`bg-yellow-50`, `bg-stone-50`, `bg-amber-50`, or any hue in the 40–100° range). The page background is cool off-white (`#F3F4F5`). Warmth comes from the maroon accent.
- **Don't** use maroon as a background wash or full-width banner. The Ten Percent Rule: maroon occupies ≤10% of any visible surface.
- **Don't** use dark backgrounds or dark mode. This is a scheduling tool used in classrooms, libraries, and outdoor benches — light mode only, high contrast for ambient-light readability.
- **Don't** set body prose below 14px. Schedule data is inherently dense; shrinking prose below 14px punishes scanning and violates the "fast to scan" principle.
- **Don't** add shadows to cards, rows, or buttons; don't animate layout properties (width, height, top, left). Use `transform` and `opacity` for the four approved motion patterns. Reduced motion: instant.
- **Don't** gate content behind reveal animations. All content must be visible in the default state. Animations enhance, not deliver.
