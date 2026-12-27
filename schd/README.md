# CrewSched (`v1.0.1`)

A vanilla HTML/CSS/JavaScript app for Daily Schedule, Crew Directory, and TA of Crew. This version includes the holistic spacing, responsive-layout, accessibility, CSS, and rendering-efficiency pass documented in `VERIFICATION.md`.

## Run

Serve this folder with a static HTTP server and open `index.html`. No Node.js, npm, compilation, or framework is required. For example, from this folder:

```sh
python -m http.server 8000
```

Internet access is required for the existing Tailwind CDN, Firebase, and image-export libraries. The HTML loads the executable `https://cdn.tailwindcss.com` script followed by the local `tailwind.config.js`; do not replace this with the Tailwind documentation site. Firebase configuration and persistence behavior remain as supplied. Use a test database or isolated fixtures for development; the app's ordinary save/delete actions can affect the configured database.

## Files

- `index.html` — semantic page structure, three matched card headers, forms, and dialogs.
- `tailwind.config.js` — shared theme tokens and compact field/action/icon-button components.
- `styles.css` — existing visual identity, table/dialog layout, responsive and export styles.
- `app.js` — schedule/directory behavior and existing business logic.
- `scheduler.js` — availability view and its existing data/export logic.
- `storage.js` — unchanged persistence layer.
- `icons.js`, `icon-observer.js` — decorative SVG rendering with batched subtree updates.
- `accessibility.js` — keyboard/focus behavior and viewport-safe card menus.
- `boot.js` — initialization.
- `request-off.js` / `rest-days.js` — read-only Request Off sync (`window.CrewRequestOff`) for the shared `crew-scheduler-request-off-v1` branch.
- `VERIFICATION.md` — changes, test coverage, preservation checks, and remaining limitations.

## Request Off (shared with the Crew Directory)

The scheduler reads the same branch the standalone Crew Directory writes, `crew-scheduler-request-off-v1/{YYYY-MM-DD}/{GROUP|NICKNAME|LASTNAME}: true`. Only the person key and the date are read; the reason and the generated image are never stored there and are never requested here.

The main schedule layout is untouched — there is no extra banner or reserved space. Instead:

- A compact icon button (`#btnRequestOff`, lucide `user-x`) sits in the Daily Crew Schedule header between the search field and the three-dot menu, at the same control height. A small orange count badge appears whenever one or more crew members have a Request Off on the selected date; the badge is hidden (inactive button) when nobody does. The button's `aria-label` and `title` follow the count.
- Clicking it opens the **Not Available at this time** dialog (`#roCrewOverlay`, title plus `Request Off — <selected date>` subtitle). It lists each requested person as an orange status dot, full name, group, and a `REQUEST OFF` badge, or shows an "Everyone is available" empty state when nobody is out. It closes with the Close buttons, Escape, or a backdrop click, and returns focus to the header icon. No date, per-person count, or tooltip about anyone's request appears anywhere except that dialog's own subtitle.
- Requested crew are still listed in the crew picker (grouped under `Request Off — not available at this time`) and can be plotted, but plotting them raises the same `Cancel` / `Plot anyway` warning as a section or TA mismatch.
- Expired dates (`< today`) are removed in one multi-path update, exactly as the Crew Directory does; cleanup runs on load, at midnight, and when the tab becomes visible again.

## Warning-only plotting

Nothing on the schedule is blocked outright. Section limits, TA mismatches and filed Requests Off are collected into one confirmation:

- Step 1 is the specific restriction dialog (`Cancel` / red `Plot anyway`) listing every conflict.
- Step 2 is a final confirmation (`Cancel` / red `Yes, plot anyway`): "Are you sure you want to plot <name>?" restating the override(s). Nothing is plotted until this second dialog is confirmed.
- `Cancel` (or Escape) on either step restores the row exactly as it was.
- Confirming both steps plots the person and the row keeps a warning sign (`td.crew-name.has-warning` + `.row-warn` triangle) whose tooltip and `aria-label` list every reason still applying to that row (the sign is absolutely positioned 7px clear of the orange accent bar, so the name stays dead-centre like any other row). The sign disappears when the row is cleared or the condition no longer holds.
- The step 1 title follows the strongest reason (`Not allowed in <section>`, `Not available for <time>`, or `Request Off — plot anyway?`); when several apply, all reasons appear in one message, e.g. "BEA is listed for SERVICE only, so PRODUCTION is outside their section. BEA is available 5PM–11PM on Tuesday, so 5AM-11AM is outside their TA."
- The Request Off header indicator and its dialog are unchanged, and the row tooltip never writes a date into the DOM — only the confirmation dialog names the date.

## Views

| Sidebar item | View | Data |
| --- | --- | --- |
| Daily Schedule | Editable daily crew schedule | Live (Firebase) |
| Crew Directory | Roster by role, with add/import/export | Live (Firebase) |
| TA of Crew | Availability table, TA editing, TA import/export | Live (Firebase) |
| Tracking | Crew duty/attendance roster in the Crew Directory card layout (role-grouped banners, search, three-dot menu) | Live crew roster; **static metric columns** |

The Tracking view mirrors the Crew Directory / TA of Crew card: the same `.crew-view-header` (title, subtitle, count pill, search box, three-dot menu), the same sticky `.directory-table` header, the same coloured role-group banners (`CC` red, `GEL` green, `CREW` blue, each with a left accent bar and a right-aligned "N people"), and the same row styling with the green status dot. After Nickname / First Name / Last Name it shows the static Duty Count column and an RO column holding each person's earliest live Request Off date (read-only, from the same `crew-scheduler-request-off-v1` branch the schedule uses; `—` when they have none).

- **Crew identities are live.** `renderTracking()` reads `directoryGroups` — the in-memory roster that `fbApply()` fills from the single `crew-scheduler-availability-v1` listener and that the Crew Directory renders — so the names, role groups, ordering and the header count pill always match the directory. It is re-rendered from `fbApply()` on every roster change, so adds, edits and removals appear without a reload.
- **Metrics are static, except RO.** Duty Count comes from the fixed `TRACKING_DUTIES` list applied by row position; no name is stored in code and nothing is written back. RO is the only live value: the earliest active Request Off date for that person, read from the database and never modified here.
- Search filters the live roster by nickname, first name, last name or group, exactly like the directory; columns are fitted to their content.

## UI conventions

Use 15px/20px semibold view titles, 13px/20px subtitles/control text, 32px controls, 26px count pills, and 8px toolbar gaps. Keep header toolbars on one row: allow searches to shrink (`min-w-0`) while preserving natural-width pills and actions. Wide data tables intentionally scroll inside their regions. Dense table controls and schedule metadata retain their existing compact exceptions.

Prefer the shared `.ui-action`, `.ui-field`, and `.ui-icon-button` components over repeating base class strings. Keep existing IDs, `data-*` hooks, delegation boundaries, and data shapes intact. Use runtime inline geometry only for measured positioning/export behavior, not ordinary static presentation.

## Time of Availability day card

Each day is one `fieldset.av-day` (14px/12px padding, legend floated inside the card) laid out as three stacked rows in a `repeat(3, minmax(0,1fr))` grid: row 1 holds "Open / Mid / Close" as three equal columns, row 2 is a full-width "Specify time" (`grid-column:1/-1`), row 3 a full-width "Rest / Not Available". All five buttons share one height (32px), radius and padding. Choosing "Specify time" renders a `from … to …` row directly beneath the three button rows; its native `<select class="av-time-sel">` elements are wrapped by the shared custom dropdown (`UI.enhanceAll`), and the select keeps the value, so the generated TA text and the stored data shape are unchanged.

## Table rendering

Every table view renders from the same cached, batched path: search text is matched against a per-row haystack built once per roster load, keystrokes are debounced (90 ms) before a re-filter, rebuilt lists go in as a single `DocumentFragment` insertion, and column fitting runs on one rAF-throttled resize handler. Scroll containers are paint-contained with sticky headers on an explicit stacking order, so headers stay flush and opaque over scrolling cells and a horizontal drag never chains to the page. Columns, data rules and row actions are unchanged. Both fitted tables (Crew Directory and Tracking) use the same canvas-measured, fixed-width `<col>` model, so column widths are a pure function of the roster — resizing can never widen them.

## Identity column widths

Nickname, First Name and Last Name have a **116 / 155 / 155 px** minimum in the Crew Directory, TA of Crew and Tracking alike (`IDENTITY_COLS` in `app.js`). The values are constants, not measurements, so the columns cannot drift or grow on resize; the tables are `width:100%`, so on a wider screen the spare width is shared across the columns and there is no empty band on the right.

## Group banner alignment

Every roster table draws its coloured group banner from one rule: `fitGroupLinesFor()` sizes the banner line from the table's scroll viewport (`clientWidth − 20`), so the group name on the left and the "N people" count on the right land on the same pixel in the Crew Directory, TA of Crew and Tracking — however wide the table content is, and at any window size.

## Deleting schedule rows

Deleting follows the same pattern as reordering. A header's ⋮ menu offers **Move Item** and **Delete Item**; choosing either puts that header into a short-lived mode — 6-dot drag handles for moving, a trash button per row for deleting — with a **Done** button on the header (Escape also exits). The trash buttons only exist while that mode is on, so the schedule itself stays clean. One tap on a trash button opens the usual delete confirmation.

## Selected states are outlines

Nothing is filled with a colour block to show it is selected. The chosen calendar day and the chosen option in any dropdown are drawn as a 1.5px ink ring on a transparent background, with the label at full ink weight — one rule in `styles.css` covers every popup, so a selection looks the same in the schedule calendar, the Tracking calendar, the TA time list and the crew picker.

## Schedule Range & Sequential Daily Workflow

Daily Schedule starts by setting a **Schedule Range** (Start Date, Number of Days, End Date — minimum **1 day**, with any maximum length you need such as 3, 5, 10, or 15 days).

- **Sequential completion:** Day 1 must be saved & completed (**Save & Complete Day**) before Day 2 unlocks, Day 2 before Day 3, and so on. Completed days (`✓`) stay clickable so you can revisit and edit any saved date (**Save Changes**) if a crew member has a schedule concern.
- **Database persistence (`crew-scheduler-schedules-v1`):** Stores the active `range` and each completed date's schedule (`days/{YYYY-MM-DD}`) including who was plotted.
- **Real-time rest day & 7th-day monitoring:** Any crew member not plotted on a completed day is recorded as resting on that date; consecutive plotted days count forward from their last rest day (`Day 1`, `Day 2`, …). Both the crew picker (`7th Day!` badge + warning confirmation) and Tracking's **Duty Count** stay updated in real time, including after retroactive edits to earlier days.

## Tracking columns: Nickname, Duty Count, and RO

Tracking displays **Nickname**, **Duty Count**, and **RO** only (`TRACKING_COLS = 3`). First Name and Last Name are hidden in this view while remaining visible in Crew Directory and TA of Crew; search still matches full names, and clicking any row opens **Last rest day** with the full name.

## Tracking has no sample data

Tracking is fully live: crew identities, the duty count and the earliest Request Off all come from the same roster and database branches the rest of the app uses. There is no sample mode and no menu item claiming one — the view's toolbar is just the name count and the search box.

## Tracking uses the same controls as everywhere else

Tracking is not a special case. Its **Last rest day** dialog uses the app's own date picker — the same calendar as the schedule header and every other date field — so no view ever hands a control to the browser. Days after today are disabled in that calendar, matching the field's own limit, and the value stored is still plain `YYYY-MM-DD`.

## Tracking: last rest day and duty count

Duty Count is not typed in and not sampled — it is **derived**. Click a Tracking row to open **Last rest day** and pick the date that crew member was last off duty (rows with no recorded date open blank rather than defaulting to today); the date is written to its own database branch (`crew-scheduler-rest-day-v1`, one date per person, separate from Request Off so neither app overwrites the other) and the count follows from it.

The rule: **duty count = days from the last rest day to today, counting the rest day itself as day 1.** Last rest 11/25 with today 11/29 gives 5 (25, 26, 27, 28, 29). Counting this way means a run of seven days shows up on the 7th day, not after it — the app warns from the 7th day onward (amber count) and never blocks anything. Only the date is stored: the count is recomputed every time, so it can never go stale. **Clear** in the dialog removes the recorded date and the row goes back to a dash.

## Count badge

The "N names" badge in the Crew Directory, TA of Crew and Tracking header uses one colour — the muted `ink-2` (`#3f3f46`) — set by a single rule in `styles.css`, so no view renders it darker than the others.

## Verification summary

Chromium passed layout checks at eight widths from 320px to 1440px, short-landscape menu/dialog checks, core search/editor/export flows, and 12 axe accessibility states with no reported violations. Tests used mocked Firebase with no live writes. This is not a substitute for manual screen-reader, cross-browser, or production-persistence testing. See `VERIFICATION.md` for details.

## Focus styling

`styles.css` owns focus styling for static and generated controls: a single 1px internal stroke (`outline-offset: -1px`), with a border-only indicator on the schedule-search wrapper. Do not add Tailwind focus rings or external outline offsets to individual templates. Keep dark-action, invalid-field, custom-checkbox-label, and forced-colors variants in the shared rules. Single-line inputs and editable table cells stay within their border boxes; textareas, long option lists, dialog bodies, and wide tables retain intentional scrolling. See the focus/overflow follow-up at the top of `VERIFICATION.md` for checks and limitations.

## Versioning & rollback

Current version: **`v1.0.1`** (defined in `boot.js` as `window.APP_VERSION` and displayed in the sidebar footer `#appVersion`). Saved restore snapshots live in `/home/user/versions/` (`manifest.json`, `CHANGELOG.md`, `revert.sh`) so any version can be restored cleanly.

