## Project Configuration

- **Language**: TypeScript
- **Package Manager**: pnpm
- **Add-ons**: prettier, eslint, tailwindcss, sveltekit-adapter, mcp

---

## Project: CRS Scheduler

SvelteKit web app that fetches UPD CRS class schedule HTML via a server proxy, generates non-overlapping schedule combinations, and ranks them by `slotsLeft / demand`. Client-side only; data persisted in IndexedDB via Dexie.

User is BS CS / COE / Engg.

### Stack

Svelte 5 (runes only, no stores) + Tailwind CSS 4 + TypeScript + Dexie (IndexedDB). Overpass Variable and Overpass Mono are self-hosted through Fontsource.

### Commands

```sh
pnpm dev      # dev server
pnpm check    # type-check + svelte-check
pnpm build    # production build
```

### Architecture

**Data layer** (`src/lib/`):

- `types.ts` — `Meeting`, `Section`, `SectionQuota`, `Course`, `Schedule`, `ScheduleResult`, `SortKey`, `BusyState`. `Schedule.id` is the sorted member CRNs joined with `-` and is the only selection key. `Section.excluded` is the auto-exclude flag (parser sets it from access rules). `Section.quotas` carries per-restriction slots/capacity/demand when CRS splits a section into quota rows. `Course.priority` (0-5, 0=no priority) weights the ranking — P1 is highest.
- `parser.ts` — Parses CRS portal `<table>` HTML via `DOMParser`. Handles at least 2 table formats (differing column layouts). Dual time notation (`10-11:30AM` vs `11:30AM-1PM`). Reads cells[4] (Remarks) + cells[5] (Restrictions), merges restriction-relevant text, auto-sets `excluded`. Section rows split by restriction quota (rowspan on CRN) become `Section.quotas` with their own slots, capacity, and demand; the matching allowed-program quota supplies the top-level numbers. Hardcoded `ALLOWED_PROGRAMS = ['BS CS', 'Engg', 'COE']`; sections whose `For:` clause names these programs are auto-included.
- `scheduler.ts` — `generateSchedules()`: MRV-ordered backtracking over section options, overlap pruning via `doMeetingsOverlap()`, gap enforcement, then `MAX_EXAMINED = 5000` leaves collected, sorted by score, sliced to `MAX_SCHEDULES = 50`. Courses offering both lecture and lab sections are scheduled as lec + lab bundles — a schedule never contains one half alone. Labs pair by their `/`-encoded lecture code (`CS 32 WFR/TVW1` → `CS 32 WFR`), else by identical meeting days, else with non-overlapping labs. Returns `{ schedules, examined, truncated, lockedConflict, lockedConflictCrns, enrolledMissingCrns }`. `enrolledCrns` are mandatory guaranteed sections seeded into every combination, scored at chance 1.00 with no priority boost: a CRN missing from the loaded courses aborts generation with `enrolledMissingCrns`; overlapping guaranteed sections (enrolled/enrolled or enrolled/locked) return `lockedConflict` + `lockedConflictCrns`. A locked/enrolled lecture or lab is completed with its matching companion. Also exports `scheduleId()`, `sectionScore()`, `scoreSection()`, `meetingsGapOK()`, `doMeetingsOverlap()`. Course priority weights section scores: `score *= 1 + (6 - priority) * 0.5` — P1 effective weight 5 (3.5×), P5 weight 1 (1.5×).
- `explain.ts` — `explainSchedule(schedule, courses, options)` reproduces the scheduler math (`fitScore` equals `schedule.score`) and breaks it into section availability, priority, early-class, and day-off factors. `diagnoseNoSchedules()` explains empty results (empty courses, locked pair, course-vs-course conflict). Already-enrolled sections report chance `1`, priority `0`, and are skipped from every factor; `enrolledCount` / `remainingCount` split the schedule.
- `format.ts` — shared `formatTime`, `formatTimeRange`, `formatMeetingDays`, `formatMeeting`, `totalUnits`, `freeDays`, `earliestStartMin`, `latestEndMin`, `dayCount`, `gapMinutes`, `DAY_LETTERS`. No component duplicates these.
- `resultStorage.ts` — versioned localStorage key `crs-scheduler:results:v1`, guarded by `courseFingerprint(courses)`. `saveResults()` / `loadResults()` / `clearResults()`. Stored `enrolledCrns` is part of the result identity, matched as an order-insensitive set; legacy payloads without the field load only while the current enrolled set is empty.
- `term.ts` — term-code helpers only: `TermSeason` (`1` First, `2` Second, `4` Midyear), `buildTermCode`, `parseTermCode`, `isTermCode`, `currentAyStart`, `inferTermCode`, `termLabel`, `batchLetterUrl`, `parseBatchUrl`, `retargetBatchUrl`, plus `TERM_CODE_STORAGE_KEY` / `TERM_SEASONS`. No DOM or storage access.
- `courseFetch.ts` — single fetch flow `fetchCourses({ names, termCode, onProgress })` using `/api/fetch-crs`; derives first letters and fetches `https://crs.upd.edu.ph/schedule/{termCode}/{LETTER}` (via `batchLetterUrl`); upserts by normalized course name so re-fetching updates instead of duplicating; returns `{ added, errors }`.
- `db.ts` — Dexie `CRSDatabase` with the `courses` table (no version bump during the overhaul).
- `index.ts` — barrel exports.

**UI** (`src/routes/` and `src/lib/components/`):

- `+page.svelte` — the workbench and the single state/action owner. Composes header, mobile tabs, rail (`CourseRail` + `Preferences` + restricted/full disclosures + pinned Generate), canvas (`ResultsPanel`), undo bar, and dialogs. Components emit callbacks only; there is no store. Responsive: ≥1024 is rail + canvas, <1024 is 44px header + 44px tabs + fixed 56px action bar.
- `layout.css` — design tokens (`@theme static`), base styles, `.btn`/`.input`/`.select`/`.label`/`.meta`/`.mono`/`.num`/`.tag`/`.notice` utilities, print rules.
- `+layout.svelte` — font imports, favicon, page chrome shell.
- `components/Dialog.svelte` — native `<dialog>` wrapper with `showModal`, Esc/backdrop close, focus return, scroll lock.
- `components/Notice.svelte` — `info`/`ok`/`warn`/`danger` notice; warn/danger are `role="alert"`.
- `components/UndoBar.svelte` — 7s undo toast, pauses on hover/focus.
- `components/LockButton.svelte`, `components/Icon.svelte` — bespoke 16/20px 8-glyph icon set; lock control with `aria-label`.
- `components/TimelineGrid.svelte` — the timetable: data-derived bounds, sticky day header/time gutter, half-hour rules, lane assignment, popover, keyboard selection, `AgendaList` alternative under 640px.
- `components/AgendaList.svelte` — chronological day-group list for small screens.
- `components/ResultsPanel.svelte` + `ComboRow.svelte` — sticky toolbar, combination index, one preview timetable, ranking detail, sections table, print, mobile sheet.
- `components/CourseRail.svelte` — add/fetch form, course list with priorities, section expansion/search, bulk exclude/include, locked summary.
- `components/Preferences.svelte` — hard filters (min gap, excluded instructors, include full sections) and ranking preferences (earliest start, days off), plus the PE 2 disclosure.
- `components/Pe2Monitor.svelte` — term-scoped cache: `pe2-term` marks which term `pe2-sections` / `pe2-previous` / `pe2-fetched-at` belong to (loaded only on a match); `pe2-show-all` is global. Switching term clears the cache without fetching; statuses new/unchanged/gone.
- `components/ScheduleCompare.svelte`, `components/RefreshDiff.svelte` — native-dialog compare (2–3 schedules, shared bounds, diff table) and refresh diff (added/removed/changed).

### Key Decisions

- Auto-exclude is regex-based: `for\s*:|reserved|^D\b` on restrictions column, `for\s+.*only|reserved` on remarks. Program-aware override checks `For:` against `ALLOWED_PROGRAMS`.
- Remarks text only merges into `restrictions` display if it contains `for\s+|reserved` patterns. "Prerequisite: None" excluded.
- Existing IndexedDB data doesn't auto-update on parser changes — the user must re-fetch courses.
- Hard filters run before backtracking (excluded sections, 0-slot sections unless `includeZeroSlot`, excluded instructors); soft preferences only affect scoring.
- Lecture and lab sections of the same course are scheduled together. A lab code of the form `<lecture code>/<suffix>` (e.g. `CS 32 WFR/TVW1`) pairs with that lecture; otherwise labs pair by identical meeting days, then by non-overlap. A locked/enrolled half pulls its companion, and a half with no companion yields no schedules. Priority applies once per course, including lec+lab pairs.
- Selection, focus, and compare are keyed by `Schedule.id`, never by array index, so filtering cannot corrupt them. Compare is capped at 3.
- Viewing full/restricted sections never changes generation: only `includeZeroSlot` does.
- Refresh shows a Review notice instead of auto-opening the diff dialog.
- Results persist after reload only while the course fingerprint matches; a mismatch discards them.
- Destructive actions (remove course, exclude/include a section, clear locks, bulk exclude/include) snapshot state and offer 7s undo instead of `confirm()`.
- Already-enrolled markers are CRN-level, not course-level: other sections of the same course remain eligible.
- An enrolled section counts as chance 1.00 (100%) and is excluded from the priority multiplier; `fitScore` and probability skip it exactly like the scheduler.
- A schedule made only of enrolled sections scores 1.00 overall — no priority, early-class, or day-off penalty applies.
- Generation is blocked while any enrolled CRN is missing from the loaded courses; the results surface lists the missing class codes and asks the user to unenlist or refresh.
- UI wording: the data field is `enrolledCrns`, but the interface says **enlisted**; actions read **Mark as enlisted** / **Unmark as enlisted**.
- UI preferences persist in localStorage: `earliestStartMin`, `minGapMinutes`, `daysOff`, `excludedInstructors`, `lockedCrns`, `enrolledCrns`, `includeZeroSlot`, `termCode`. Legacy `showZeroSlot` is migrated once and removed; `showExcluded` is gone.
- The selected term lives in `termCode`; the default is date-inferred (`inferTermCode()`), malformed stored values are removed and replaced by the inferred default, and the inferred default is not persisted until the user changes the selection. The school year is entered as its start year (`2010`–`2099`); the end year is derived (`start + 1`) and read-only.
- Refresh retargets stored batch-schedule URLs to the selected term (`retargetBatchUrl`).
- The PE 2 cache is scoped by `pe2-term`; changing term clears cached sections/previous/fetched-at but keeps `pe2-show-all`, and never auto-fetches.
- Svelte 5 `$state` proxies cannot be sent to IndexedDB (structured clone fails). Deep-clone with `$state.snapshot()` before `db.courses.put()` / `bulkPut()`.
- No page-local CSS beyond layout composition; visuals come from `layout.css` tokens and utilities.

### Known Issues

- No multi-format auto-detection — fixed column indices assumed.
- `ALLOWED_PROGRAMS` hardcoded, not configurable via UI.
- The default term is date-inferred; the app does not query CRS for the active term, and a stale persisted `termCode` is not auto-advanced.

### Design Context

**Creative North Star:** "The Timetable" — grid-forward, data-dense, utilitarian. The schedule IS the interface. See `DESIGN.md` for the full visual spec, `PRODUCT.md` for strategic context.

**Key visual rules (extracted from DESIGN.md):**

- **Ten Percent Rule**: UPD Maroon (`#7B1113`) occupies ≤10% of any screen — primary buttons, checked/selected controls, rank markers, 1px selected rules only.
- **No-Cream Rule**: Page background is cool off-white (`#F3F4F5`). Never warm-tinted neutrals (40–100° hue).
- **Mono Identity Rule**: Mono is confined to control-rail identifiers — CRNs, course codes, section codes. The generated schedule, agenda, sections table, print, and compare/diff use tabular Overpass (codes 600, CRNs 500). Never set times, slots, ranks, or chances in mono.
- **Flat-By-Default Rule**: No shadows at rest or on hover. Shadows only on dialogs and popovers.
- **No-Kicker Rule**: Sentence-case structural labels, never tiny tracked uppercase eyebrows. The only uppercase is `MON`…`SAT`.
- **No dark mode**. Light mode only. Body prose ≥14px.
- **No SaaS clichés**: no gradient text, glassmorphism, hero sections, pills, `rounded-full`, or side-stripe borders.

**Color palette:** Maroon `#7B1113` · Canvas `#F3F4F5` · Surface `#FFFFFF` · Surface 2 `#FAFAFA` · Ink `#191818` · Ink 2 `#4B4A4A` · Ink 3 `#6E6B6B` · Rule `#E3E5E7` · Control border `#8A8D90` · Ok `#1F6B45` · Warn `#8A5A00` · Danger `#A32626` · Info `#2B5566`

**Typography:** Overpass Variable (all UI, numerals, times) · Overpass Mono (CRNs, course codes, section codes only)

**Components:** Radius 2/3/4/6 only · 36px controls (44px under 1024px) · 1px hairline rules instead of cards · selected rows use background + marker + `aria-current` · dialogs are the only bordered floating surfaces.

### Svelte MCP Tools

When writing Svelte code, use the Svelte MCP server tools: `list-sections` first, then `get-documentation` for relevant sections, and `svelte-autofixer` to validate before sending code.
