# Design

The visual and interaction spec, merged from the pre-kickoff `IMPLEMENTATION_PLAN.md` (design additions and UX principles). Features reference it for screens marked `[review]`. Words follow SPEC.md Terminology.

## Visual language
- Dark editorial: background ink `#14110F`, primary text paper `#F2EDE3`.
- One accent, gold `#D4A24C`: calls to action, active states, progress fills, streak indicators.
- Type stack: Source Serif 4 (body serif), Fraunces (display and headings), JetBrains Mono (kickers and labels), Geist (UI sans).
- Two weights: Regular for body, Medium for labels.
- Generous whitespace: line height 1.75 in the reader, 1.55 in UI.

## Paper tones (reader only)
| Paper tone | Background |
| --- | --- |
| cream | `#F8F1E0` |
| sepia | `#EDE2CD` |
| paper | `#E8E0D0` |
| night | `#262320` |
| truedark | `#0D0B09` |

Each needs a text colour with at least 4.5:1 contrast (FEAT-009, REQ-039).

## Content state colours
| Content state | Background | Text |
| --- | --- | --- |
| private | `rgba(138,130,117,0.14)` | `#A89F8E` |
| draft | `rgba(122,148,114,0.14)` | `#A8C29F` |
| scheduled publish | `rgba(212,162,76,0.14)` | `#D4A24C` |
| public | `rgba(199,90,58,0.16)` | `#E08263` |

## Motion
- Page turns: 300 ms ease-in-out perspective flip; cross-fade under `prefers-reduced-motion`.
- Content state changes: 200 ms slide with colour shift.
- Save indicator: fades in and out, never jarring.
- Reader top bar and bottom pill: 300 ms opacity transition on mouse idle and activity.

## Accessibility
- Every interactive element at least 44×44 px.
- Colour choices meet WCAG AA on every paper tone.
- Reader font size 12–28 px.
- Visible focus indicators for keyboard use on web.

## Mobile
- Bottom tab bar: Home, Explore, Write, Library.
- Editor toolbar floats above the keyboard.
- Reader controls appear on tap and fade after 3.5 s of inactivity.
- Archive card appears at the top of Home on the first open each day.

## Screens by feature

### FEAT-004 Auth and profiles
- Auth pages on ink background, gold call-to-action button, Fraunces wordmark centred above the form. *(not built)*
- Onboarding in 3 steps with a progress bar; step 2 is the interest picker: 8 tiles in a 2×4 grid (Personal essays, Short fiction, Poetry, A novel, Letters & journals, Criticism, Travel writing, Just notes for now), multi-select, gold outline when selected. *(built)*

### FEAT-005 Documents and pages
- Format picker: ink background, three large tiles (portrait, landscape, square) with aspect previews. *(not built)*
- Editor: 60 px left tool rail (type, image, quote, highlight block, format, aA); 280 px right inspector (W/H/X/Y, wrap mode Inline/Tight/Around/Behind, typography preset, word count, read time, format, margins); dot-grid canvas background (24 px); format chip top-left; zoom and page counter in a 28 px bottom status bar; page surface `#FAFAF8` with a deep shadow. *(built)*
- Not built yet: wrap-mode engine per image zone, zoom 25–200 % with trackpad pinch.
- Document lists show a content-state pill using the colours above. *(not built)*

### FEAT-007 Publish pipeline
- State toggle shows a gold "SCHEDULED" pill with the date for a scheduled publish. *(built)*
- Publish modal: When (Now / Tomorrow 9 am / In one week / Pick a date) and For whom (Everyone / Followers only / Link only) are built. Not built: margin-note permission (Anyone / Followers / No one), notify-followers toggle, document preview strip, "You can roll back to draft any time" reassurance.

### FEAT-009 Reader
- Desktop two-page spread with a centre rule; drop cap on the first paragraph; pull-quote callout with display italic. *(built)*
- Top bar: back arrow, centred italic title, bookmark, quote and share icons. *(built)*
- Bottom floating pill: paper tone swatches, font size ±, typeface name, highlight colour swatches, read-time clock. *(built on web; mobile reader not confirmed to match)*
- 2 px gold progress strip at the bottom edge; page footers `· N · / TITLE`. *(built)*
- Mobile reader still uses inline styles instead of NativeWind. *(gap)*

### FEAT-010 Explore
- Landing page: 96 px Fraunces hero ("Write what matters. Publish when it does."), marquee strip, three feature blocks with previews, manifesto section, three-tier pricing, four-column footer. *(built)*
- Explore: mood filter pills (horizontal scroll), time filter (Today / This Week / All time), editor's letter card, document cards with mood chips, collections row. *(built)*
- Collection page: per-document editor notes built; not built: oxblood gradient hero, curator byline, document count and total read time, related collections strip.
- Search palette on `⌘K` / `Ctrl+K`: results with kind, title, author, read time and the matched excerpt in gold; facet sidebar; ↑ ↓ Enter navigation; recent searches in localStorage. *(partly built)*
- Author profile: gradient banner (oxblood → ink) with avatar, stats row (documents, readers, followers, streak days), shelf filter tabs, up to 3 pinned documents, follow toggle. *(partly built; pinning not built)*

### FEAT-011 Comments and polls
- Margin panel with three tabs: comments anchored to passages (likes, replies), heat strip of highlight density, polls; numbered anchor pins in the right margin; analytics strip (reads, finished %, highlights, last 7 days). *(partly built)*

### FEAT-012 Anthologies
- Running order with drag-to-reorder, contributor list, cover preview with spine and sepia texture, totals (words, read time, format, bind date), "Bind & publish". *(partly built; ePub export is out of scope)*

### FEAT-013 Studio and dashboard
- Studio: four columns (private, draft, scheduled publish, public); cards show kind chip, word count, relative time, draft readers (draft), countdown "Publishes in 2d 14h" (scheduled), reads and highlights (public); calendar view of the next 30 days; drag between columns changes content state. *(built)*
- Streak: 21-day bar chart with gold bars at varying opacity and today outlined; annual 365-day heatmap with totals header and current/longest/average stats. *(built)*
- Mobile home: archive card (oxblood `#7A2E26`, "Continue →" and "Read it") and streak strip. *(built)*
- Focus mode: streak ribbon, large mono session timer, word goal bar, ambient sound label. *(partly built; soundscapes out of scope)*

### Later (not in any current feature)
- Settings: 9-section sidebar (Profile, Account, Billing, Custom domain, Notifications, Reading defaults, Writing defaults, Export & API, Quiet hours); only Profile, Writing defaults and Reading defaults exist.
- Notifications page with filter tabs and preferences.
- Mobile focus mode and the onboarding coachmark on the Write tab.
