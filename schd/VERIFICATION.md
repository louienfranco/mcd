# Global focus / overflow follow-up

## Updated files

- `styles.css`: replaced the global 2px outer focus outline, separate editable-cell shadows, search-wrapper outer outline, and checkbox-label outer outline with a consistent 1px internal indicator. The outline overlaps the existing border instead of creating a second external border. Bordered schedule search uses only its wrapper border-color change; its input does not get an additional outline. Dark actions and checked custom checkboxes use a light indicator; invalid fields retain a red indicator; forced-colors uses the system Highlight color. A constant transparent 1px outline at rest prevents transition-all from briefly animating a wider browser outline on focus.
- `styles.css`: explicit border-box sizing; shrinkable fields/wrappers; removed editable-cell negative margins; constrained cell width; contained horizontal dialog-body overflow; kept group-dialog scrolling in its body rather than the native outer dialog. Single-line inputs use overflow:clip, while native text/caret scrolling, multiline textarea/editable scrolling, long option lists, and wide table scrolling remain available.
- `index.html`: removed conflicting focus-ring/outline utility recipes from static controls.
- `app.js`: removed those recipes from dynamically generated inputs, editable cells, buttons, date controls, and option lists. Calendar today's marker now uses an underline instead of an external ring, avoiding stacked focus/calendar rings.
- `README.md` and this report: documented the shared rule and follow-up checks.
- `crew-scheduler.zip`: rebuilt with the updated static app and documentation.

Other JavaScript files and Tailwind configuration were audited but required no changes. No handlers were added, removed, or rewritten. All 147 HTML IDs and every non-class HTML attribute (including data hooks and inline event attributes) compare identically with the preceding archive. Parsing/AST comparisons of all eight JavaScript files confirm unchanged executable structure; the only changed JavaScript literals are 29 presentation/class strings in app.js.

## Follow-up tests

Chromium, mocked Firebase, viewport configurations **320×568, 375×812, 667×320, 900×900, 1440×900**:

- **1,058 successful focused-control checks across 61 test contexts**: all three views, schedule menus, group/editor/add-person/delete overlays, custom options, active editable cell, date calendar, crew picker, time listboxes/labels, and native/future input types. One short-landscape dropdown context closed before option traversal; its option styling was covered at the other four configurations.
- Compared each target and ancestor before/after focus: no new horizontal/vertical overflow flags, no border-box dimension changes, and no document-level horizontal overflow in the tested states. Existing scrollable content was not required to fit without scrolling.
- Checked computed focus styles: no stacked box shadows or heavy outlines; visible controls use a 1px outline with -1px offset, or the schedule-search wrapper border. Hidden custom-checkbox inputs were checked separately through their visible labels in checked/unchecked states.
- Confirmed long single-line text still scrolls to its caret without a visible field scrollbar.
- Confirmed a native text input retains the internal 1px indicator in emulated forced-colors mode.
- **Zero uncaught JavaScript errors; zero mocked remote writes.**

This focused follow-up did not repeat every export or axe check from the earlier holistic pass below. Firefox/Safari and manual assistive-technology testing remain recommended. External native operating-system select/date popups are browser/OS UI, not CSS-controlled page surfaces.

---

# Holistic UI optimization — verification report

## Scope and preservation

Audited all HTML, CSS, and JavaScript in `src/`: `index.html`, `styles.css`, `tailwind.config.js`, `app.js`, `scheduler.js`, `accessibility.js`, `icons.js`, `icon-observer.js`, `boot.js`, and `storage.js`. Documentation and the downloadable archive were refreshed. The uploaded original remains untouched; no build pipeline, framework, dependency manifest, or root entry point was added.

- All **147 pre-pass functional DOM IDs** remain intact.
- All **12 static application data-attribute signatures** are preserved. Dynamic row indexes, keys, actions, and select-option indexes retain their existing hooks.
- `storage.js` and its data structures/keys are unchanged.
- **34 key business/data function bodies** compare byte-for-byte with the pre-pass code: 26 schedule/directory functions and eight availability/data-formatting functions.
- Firebase project configuration, database paths, import/export formats, scheduling constraints, time/hour calculations, and save methods were not changed.

## What was unified

### Card headers, toolbars, and table alignment

Daily Schedule now follows the Directory/TA benchmark: a title/subtitle block and compact single-line toolbar. The existing schedule search, total-hours badge, and menu were moved into this structure without replacing their IDs or event bindings. Search is no longer an extra topbar item unique to one tab.

- Titles: **15px / 20px**, semibold.
- Subtitles and control text: **13px / 20px**.
- Controls: **32px** high; count/total pills: **26px** high.
- Toolbar gap: **8px**; title block to toolbar: **12px**.
- Header padding: **16px**, with **20px horizontal padding** above 640px.
- Left groups shrink via `flex-1 min-w-0`; searches cap at 240px; pills/actions stay nonshrinking.
- Very narrow phones retain the prior tighter gaps. Filtered count text is visually capped/ellipsized rather than displacing the input and buttons; its full DOM text remains available to assistive technology.
- Dense schedule metadata/cell controls remain intentional exceptions; data tables scroll within their named regions instead of compressing all columns.

In the tested loaded states, **toolbar Y and table-scroll-region Y matched across all three views at every tested width**. The hours badge and name-count pills retain different content and natural widths; this is intentional, not a claim that every internal X coordinate is identical for different text.

### Forms, dialogs, and dropdowns

- Shared compact action/input/icon-button components are defined with `addComponents` in the existing CDN Tailwind configuration.
- Repeated long base class recipes were replaced with those shared components while preserving color/variant utilities and functional hook classes.
- Dialog titles, body padding, footer padding, control heights, and gaps follow the same compact scale.
- Dialog bodies can shrink and scroll; headers/footers remain available. Footer wrapping is deliberate when necessary on small or short screens.
- Group-item rows now give name/time inputs usable width; long validation text wraps without pushing remove buttons outside the dialog.
- Card menus and custom dropdowns choose the available side of their trigger, clamp to the viewport, and scroll internally when necessary.
- Existing palette, border styles/colors, shadows, and radii remain intact.

## Code and accessibility cleanup

- Added named pixel-based control and typography tokens without changing the legacy 13px root (which would have rescaled the whole app).
- Eliminated static inline style attributes from the HTML. Runtime inline geometry remains where required for popup positioning, drag ghosts, canvas exports, and measured column widths.
- Display-only states for the picker, form fields, and image-loading UI now toggle Tailwind `hidden` classes.
- Removed the unused directory-heading offset observer/CSS-variable writes and an unused legacy combobox implementation. The current crew-picker dialog and its data rules remain unchanged.
- Removed unused availability presentation helpers/constants; made dropdown initialization idempotent.
- Cached static availability DOM lookups and the directory measurement canvas.
- Delegated time-listbox click/double-click events instead of attaching listeners to every regenerated option; identical select renders are skipped.
- Popup scroll positioning is coalesced with requestAnimationFrame.
- Dynamic icons are rendered only in newly added subtrees, batched per frame, rather than rescanning the document for each icon mutation. Decorative SVGs are hidden from assistive technology.
- Added/restored semantic headers, dropdown label associations, accurate picker/section-menu expanded state, menu Escape focus restoration, and focus restoration for overlay closures.
- Removed duplicate sizing declarations and obsolete presentation measurements; retained export/print, drag, sticky-table, reduced-motion, and custom-control rules that are still used.

## Verification performed

### Static — passed

- JavaScript parsing for all eight JS files.
- Existing functional ID and data-attribute preservation against the pre-pass archive.
- Local HTML script/stylesheet path resolution and correct shared CDN/config order.
- No static `style` attributes left in `index.html`.
- Storage implementation unchanged and 34 business/data function comparisons passed.

### Chromium layout — passed

Tested **320, 375, 640, 768, 899, 900, 1024, and 1440px** widths. All three views had:

- A single-row toolbar with no search/action overlap.
- Matching toolbar and table-top vertical positions when switching views.
- No document-level horizontal overflow.
- Intentional horizontal scrolling contained inside the wide data tables.

Dialog checks also covered **320 × 568**, **375 × 812**, and **667 × 320** viewports. Tested dialogs stayed inside the viewport without horizontal overflow. All three card menus fit in the short landscape viewport and restored focus to their trigger on Escape.

### Functional UI flows — passed

- Tab/view navigation and active-state switching.
- Group validation, live hours preview, and local group creation.
- Date picker selection and TA listbox opening/cancel.
- Crew search/picker opening and cancel.
- Directory search, person preview, and availability editor open/cancel.
- Add Person group-dropdown keyboard selection and cancel.
- Retained add-row and delete-confirmation overlay shells.
- Section-menu opening/closing with correct expanded state.
- Availability search/empty state.
- Schedule JSON and availability CSV downloads.
- Real CDN html2canvas generation: sample schedule JPEG **1428 × 1916px**, directory JPEG **2824 × 2824px**.
- **Zero uncaught JavaScript errors** during the tested flows.

Tests used an isolated **40-person Firebase fixture**. No live database data was read or written by these test flows; the fixture recorded zero remote-write attempts.

### Automated accessibility — passed

axe-core 4.10.3, WCAG 2 A/AA and WCAG 2.1 AA checks, after opening transitions settled:

| Tested state | Reported violations |
| --- | ---: |
| Daily Schedule | 0 |
| Crew Directory | 0 |
| TA of Crew | 0 |
| Group dialog with invalid time, 320px | 0 |
| TA picker, 320px | 0 |
| Crew picker, short landscape | 0 |
| Person preview, 375px | 0 |
| Availability editor, 375px | 0 |
| Add Person, 375px | 0 |
| Add-row overlay, short landscape | 0 |
| Delete-confirmation overlay, short landscape | 0 |
| Schedule image preview | 0 |

## Remaining edge cases / review notes

- Automated checks are **not a WCAG certification**. Human screen-reader testing and Firefox/Safari testing remain advisable.
- On very narrow phones, preserving full action labels and one toolbar row necessarily leaves a narrow search field. The input remains editable; filtered count labels may ellipsize. A dedicated mobile search screen would be a separate UX decision.
- Normal loaded views have matching vertical geometry. Deliberately shown errors/status messages, validation feedback, user-edited long headings, and different data naturally change content dimensions; no absolute zero-CLS guarantee is claimed.
- Long schedule/directory cell values intentionally ellipsize inside fixed data columns; tables retain horizontal scrolling where required.
- Destructive live operations, production Firebase rules/connectivity, every backup-import edge case, and extremely large rosters were not tested. Business behavior was preserved, not redesigned.
- Tailwind, Firebase, and image export still depend on external CDNs/services. Tailwind's Play CDN remains a development/prototyping runtime dependency of the requested zero-build approach.
- Temporary browser/test dependencies and fixtures were removed from the deliverable. The app remains static HTML/CSS/vanilla JS.


## Request Off integration (shared branch)

Read-only integration of the dates filed in the Crew Directory (`crew-scheduler-request-off-v1/{date}/{GROUP|NICK|LAST}: true`).

Added:

- `request-off.js` — subscribes once, keeps a boolean map keyed by date and person key (case-insensitive fallback), drops expired dates, and exposes `has(key, date)`, `keysOn(date)`, `isLoaded()`, `onChange(fn)`, `start(firebase)`.
- `app.js` — `requestOffOnDate()`, `requestOffPeople()`, `renderRequestOffIndicator()` (originally `renderRequestOffPanel()`); the picker gains `PICK_GROUP_TITLE[6] = 'Request Off — not available at this time'`, a disabled orange entry per requested person, `handleCrewName()` refuses them before the section rule, `crewPickChoose()` refuses them, and `rowHtml()` flags an already-plotted person.
- `index.html` — the `Not Available at this time` UI. (Originally an inline `#roPanel` region above the table; replaced by the header button `#btnRequestOff` and the `#roCrewOverlay` dialog — see the revision below.)
- `styles.css` — Request Off styles (`.ro-panel`/`.ro-item`/`.ro-badge` then `.ro-badge-count`/`.crew-name.has-ro`) in the existing token palette (orange `#ea580c` / `#fff7ed` / `#9a3412`), plus forced-colors and print handling.

Verified with a mocked Firebase (no live writes): panel shows exactly the requested people for the selected date with no date text; expired dates and other dates are clean; picker entries are disabled and grouped; clicking and pressing Enter on them plots nothing; typing a requested name shows the blocking notice; a person plotted earlier is flagged; normal plotting, search, add person, TA preview/edit, date switching and the TA view still work; zero console errors; axe reports no violations at 1440px and 375px, with no horizontal overflow; the expired-date purge is a single multi-path update that never touches an active date. The temporary test harness and browser dependencies were removed from this folder afterwards.


### Revision: header indicator instead of the inline banner

The inline panel was removed so the schedule keeps its original vertical layout. The list now lives behind a header icon.

Implemented: `#btnRequestOff` (lucide `user-x`, `.btn-request-off`) plus the `#roBadge` count badge in `.schedule-card-actions`, before the three-dot menu; `#roCrewOverlay` dialog reusing the person-preview markup pattern (head/sub/close, scrollable `ui-dialog-body`, footer button); `renderRequestOffIndicator()` replaces `renderRequestOffPanel()` and also redraws an open dialog; `openRoCrew()` / `closeRoCrew()` / `roCrewDraw()` in `app.js`; `.ro-badge-count`, `.ro-item`, `.ro-empty` styles replacing the panel styles.

Verified with a mocked Firebase: the inline panel no longer exists; the icon sits left of the menu at the same 32px height as the search field and menu button; the table and card geometry are byte-identical with 0 and 2 requests; badge shows `2` on the request date and hides on a plain date, with matching `aria-label`/`title`; the dialog lists the requested people (dot, name, group, badge) with no expired entries, and shows the empty state otherwise; Escape, backdrop and both buttons close it and focus returns to the icon; `aria-expanded` tracks state; the picker still disables requested crew and typing their name is still refused; schedule menu, search, person preview, TA editing, add person and the TA view still work; axe reports no violations for the dialog at 1440px and 375px; no horizontal overflow at 375px; zero console errors. Temporary test harness and browser dependencies were removed from this folder afterwards.


## Fix: mobile blank gap under the top bar (Crew Directory / TA of Crew)

Cause: a stray `</section>` left in `index.html` when the Request Off banner was removed. It closed the `section.content` workspace right after the schedule card, so on every view the visible cards were the workspace's siblings in `<main>`: the empty `.content` (flex, min-height 0) kept its space at the top and the directory/TA card was pushed to the bottom of the viewport. The schedule view never showed it because the closing tag was emitted after that card.

Fix: removed the stray closing tag so `#directoryCard` and `#schedulerCard` are the workspace's children again (the workspace closes once, before `</main>`). No CSS changed.

Verified: at 320/375/430px the first card now starts 13px below the 56px top bar on all three views (schedule, Crew Directory, TA of Crew) instead of 344–415px; no horizontal overflow; sticky column headers still pin while the table scrolls; the hamburger drawer still opens over the content and the dim overlay closes it; the Request Off badge/dialog still work; the desktop sidebar offset, 16px workspace padding and card proportions are unchanged; zero console errors. `crewApp/` uses a different shell (no sidebar/topbar) and already sits 12px under its app bar, so it was left untouched.


### Revision: every plotting block is now a warning

Implemented in `app.js`: `plotWarningList(key, nick, row, sec, withDate)` collects the active reasons (Request Off, section limit, TA mismatch); `plotWarningTitle()` picks the heading; `confirmPlotWarnings()` shows one `Cancel` / red `Plot anyway` dialog (guarded against double-opening); `plottedWarnings(row, sec)` drives the row sign. `handleCrewName()` no longer refuses anybody — the "Not allowed in this section" OK-only alert and the Request Off block are gone, the TA-mismatch confirm is folded into the same dialog, and the picker lists Request Off crew as selectable (still in their own group). `refusalText()` and the old per-reason block path were removed. `rowHtml()` renders `tr.has-warning` + `td.crew-name.has-warning` + a `.row-warn` triangle with `role="img"`, an `aria-label` and a `title` listing the reasons. `styles.css` gains the `.row-warn` rules (the name shifts 12px so the sign never overlaps) and keeps forced-colors output.

Verified with a mocked Firebase: section-only mismatch shows one dialog, `Cancel` leaves the row untouched, `Plot anyway` plots and flags the row; TA mismatch behaves the same; Request Off crew appear enabled in the picker, plotting them raises the dialog naming the date, and the row sign says "this date" only; section + TA arrive together in one message and both appear in the row tooltip; the sign survives re-renders (search filter) and clears when the name is emptied; a person with no mismatch plots with no dialog and no sign; the RO header badge/dialog still work and clear on a date without requests; axe reports no violations for the dialog and the table at 1440px and 375px; zero console errors.


### Revision: two-step (double) confirmation before an override is plotted

`confirmPlotWarnings()` in `app.js` now chains two dialogs on the shared `UI.confirm` component: step 1 keeps the restriction dialog (`Cancel` / red `Plot anyway`, title from the strongest reason, all reasons listed), and only its confirmation opens step 2 — `Are you sure you want to plot <nick>?` with `Cancel` / red `Yes, plot anyway`, which restates every override and warns that the row will keep a warning sign. The plot (`apply()`) and the row sign happen only after step 2 resolves true. Focus is returned to the trigger between steps, so both dialogs restore focus correctly; a single `plotWarnOpen` guard still prevents a second flow opening.

Verified (mocked Firebase, 32 assertions): section-only, TA + section, and Request Off cases each show step 1 then step 2; nothing is committed and no warning sign appears until step 2 is confirmed; cancel or Escape on step 1 aborts before step 2; cancel or Escape on step 2 aborts without touching the schedule; confirming both steps plots the person and shows the row sign with the right reasons; the picker path goes through the same two dialogs and cancelling restores the previously committed person; a restriction-free plot shows no dialog at all; axe reports no violations for either step at 1440px and 375px, both fit the viewport, and the console stays clean.


### Revision: spacing between the warning bar and the warning sign

The 3px orange accent is an inset shadow on `td.crew-name.has-warning`; the sign is absolutely positioned at `left:10px` (7px clear of the bar). In reorder mode the drag handle owns the left edge, so the sign moves to `left:34px`.

Follow-up (centring): the first version shifted the name box by `margin-left:28px`, which pushed warning names right. That shift is removed — the warning row's `.crew-input` now keeps the identical box (`margin-left:0`, unchanged width) and only gains symmetric `padding:0 20px`, so the text centre is mathematically unchanged while long names ellipsize before reaching the sign.

Measured at 1440px and 375px with a warning row (THEO) directly above a normal row (CC AARON): both name boxes are 155.8px wide with identical left edges and both centres land at exactly the same offset (81.65px), the sign is `position:absolute`, 7px clear of the bar and outside the text padding, rows keep the same height (29.6px), and there are no console errors. Row colours, tooltip/aria-label text and all scheduling logic are untouched.

### Revision: Time of Availability day card (legend spacing, 3 + 2 grid, custom time dropdowns)

`src/`:
- **Legend spacing.** The card is a `fieldset` whose markup still carries Tailwind utilities (`px-2 pb-2 pt-1.5`). Those won the cascade over the stylesheet and squeezed the padding to 4.9px/6.5px, so the legend sat 5.9px from the border. `styles.css` now ends with one TA block whose `.av-day` rule is `padding:14px 12px 12px!important` plus `margin:0 0 12px!important`; the legend is `float:left;width:100%;margin:0 0 10px` so its top now sits **15px** inside the card (padding 14px + 1px), on all seven days.
- **Balanced grid.** `.av-day .av-opts` is a flex-wrap row with `gap:6px`; each `.av-opt` is exactly `(100% - 12px)/3` wide, and the two `av-wide` buttons ("Specify time", "Rest / Not Available") take `(100% - 6px)/2`, so the row is 3 + 2 and both rows are flush with the card edges (`--av-w` also covers `av-grid-2` for the "Can duty in" card). `.av-opt` is a centred flex box with `min-height:32px;line-height:16px`, which kills the stretched "Specify time" cell — all five buttons measure one height (32px) and land on exactly two rows.
- **Custom time dropdowns.** `availRenderTimes()` emits a stable-id `<label class="av-time-lbl" for="av-time-<Short>-from">from <select class="av-time-sel" id="…">…</select></label>` pair; `UI.enhanceAll` (selector now includes `select.av-time-sel`) wraps each select with the app's existing popover widget and hides the native control. The label is a two-column grid (`2.5em` caption + flexible control), so "from"/"to" captions align and both dropdowns are the same size on one line. The native `select` stays the value holder, so `availReadTimeSelects()` and the generated TA text are byte-identical.

`crewApp/` received the same three changes (`.av-day`, legend, flex 3 + 2 grid, `.av-opt` centring, `.av-time-lbl` grid) and reuses `CrewUI.enhance`.

Verified with a mocked Firebase (`src/.qa_avail.py`, 33 assertions, all passing, zero console errors): legend gap 15px on all seven cards; 5 buttons at 3 + 2 with one height and the last row exactly two equal halves of the card width; `Specify time` renders two custom buttons (`ui-select-button`) with identical top/width at 32px and the native selects hidden; the popover lists 24 options with the current one marked selected; picking `10AM` updates the label, the native value (`10`/`17`) and the output line `Monday: SPECIFY 10AM-5PM`; ArrowDown opens and Escape closes; outside click and scroll dismiss; Rest still disables Open/Mid/Close/Specify and removes the time row; the crewApp half of the run repeats the same checks. Screenshots: `src/.qa-avail-src.png`, `crewApp/.qa-avail-crew.png`.

### Revision: day cards rebuilt as the 3-row stacked layout

The 3 + 2 flex grid (three buttons, then two half-width ones) is replaced by a three-row stack in both apps. `.av-day .av-opts` is now `display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px`; every `.av-opt` keeps `width:auto` and the `av-wide` "Specify time" / "Rest / Not Available" buttons take `grid-column:1/-1`, so row 1 is three equal columns and rows 2 and 3 are each full width. `display:grid!important` is required in `src/` because the dialog markup still carries Tailwind `grid-cols-3`/`flex` utilities on the container. The "Can duty in" section card keeps its own two-column variant via `av-grid-2`. Card padding (14px/12px, `!important` over the Tailwind utilities), the floated legend (15px from the border, never clipped) and the custom `from`/`to` dropdowns (delegated to `UI.enhanceAll` / `CrewUI.enhance`, native selects hidden) are unchanged.

Verified with mocked Firebase (`src/.qa_stack.py`), 54 assertions, all passing, zero console errors, in **both** apps at **1440 / 375 / 320px**: every one of the seven day cards reports 3 rows with column counts `[3, 1, 1]`, legend gap ≥ 10px with no clipping, five buttons at exactly one height, row 1 three identical widths and rows 2–3 equal to the full three-column span; no horizontal overflow; all 7 days × 5 shift states toggle on and off; `from`/`to` render two custom buttons (no visible native `<select>`) at 32px, aligned on one row, equal width, sitting below the button rows; the popover exposes 24 options; picking `10AM` updates the label, the native value (`10`/`17`) and the TA line `Monday: SPECIFY 10AM-5PM`; Rest still disables the other shifts and hides the time row. Screenshots: `src/.qa-stack-src.png`, `src/.qa-stack-crewApp.png`.

### Feature: "Tracking" navigation section (static schedule-style table)

Added as the fourth sidebar item, directly below "TA of Crew", with the same `nav-btn` pill markup, hover state, `.active` highlight and `aria-current="page"` handling, including inside the mobile hamburger drawer.

- `index.html` — new `#navTracking` button (`data-lucide="activity"`) and a `#trackingCard` section that mirrors the daily-schedule card shell (card head, title, subtitle, row-count badge, a "Static" tag, and a `table-wrap` scroll region containing a `.schedule-table` with the same six-column `colgroup`).
- `icons.js` — the Lucide `activity` icon was added to the local sprite map (18 icons total).
- `app.js` — `showView()` gained a `tracking` branch that toggles `#trackingCard`, moves the active pill and `aria-current`, sets the page title to "Tracking", and closes the drawer like the other views; `renderTracking()` renders fixed placeholder rows (3 sections + 9 crew) from the constant `TRACKING_ROWS`. No schedule, directory or availability code path is touched.

Verified with a mocked Firebase at 1440 / 390 / 320px (`.qa_tracking.py`, 27 assertions, 0 failures, 0 console errors): four nav items in order with rendered SVG icons, equal pill heights/widths, Tracking below TA of Crew and fully visible; each of the four items shows exactly its own card, sets the single active pill and `aria-current`, and (on mobile) closes the drawer; the Tracking table's headers match the schedule columns, the badge reads "9 rows", the table uses the live `--schedule-width` (688px) and the same column widths (163/181/163/78/51/51), cells keep non-zero heights, the table scrolls inside its own region without page-level overflow, and the view exposes zero editable controls. Screenshots: `.qa-tracking-desktop.png`, `.qa-tracking-mobile.png`.

### Revision: Tracking rebuilt in the Crew Directory / TA of Crew table language

The static Tracking view no longer borrows the schedule-table shell. It now uses the roster card structure end to end.

- `index.html` — `#trackingCard` is a `.crew-view-header` card (title "Tracking", subtitle "Crew duty and attendance tracking", `#trackingCount` pill reading "20 names", `#trackingSearch` labelled "Search name or group", and a `#btnTrackingMenu` three-dot menu with `#trackingMenuPanel`), followed by a `.directory-scroll` region holding a `.directory-table` with sticky `<thead>` and three tbody sections (`trackingCC`, `trackingGEL`, `trackingCREW`) plus a `colspan="9"` empty state. Columns: Nickname, First Name, Last Name, Group, Duty Count, Hours, RO / Absence, Attendance, Status.
- `app.js` — `TRACKING_PEOPLE` holds 20 sample crew (5 CC, 5 GEL, 10 CREW) with sample duty/hours/absence figures. `renderTracking()` rebuilds the three role groups with the same `directory-group` banner markup (role + "N people"), the same `directory-person` rows with the green `.ta-dot`, and a Status cell with a green/grey dot. `fitTrackingColumns()` sizes each column from its header and widest cell. The search input filters by nickname, first/last name and group; the menu opens/closes like the directory's (Escape and outside click). CSS adds `#trackingCard` to the shared `.crew-view-header` sizing and styles the numeric/status columns.
- Live data untouched: the view reads no Firebase value, writes nothing (verified `window.__writes === 0` after full interaction), and still exposes no editable control other than the search box.

Verified at 1440 and 390px (`.qa_track2.py`, 32 assertions, 0 failures, 0 console errors). Measured parity with the Crew Directory card: identical header padding, title size/weight/family, subtitle type, 26px count pill with matching radius, 32px search input, 32px three-dot button, identical sticky `th` padding/size/weight/background, and identical row padding/font size; the role banners use the same 6px padding and the directory palette (`#fef2f2`/`#b91c1c` + 3px red inset, `#f0fdf4`/`#15803d` + green, `#eff6ff`/`#1d4ed8` + blue). Content checks: headers match, 20 rows each with a green dot and a status pill, no column truncation (Nickname 116 / First 92 / Last 108 / Group 60 / Duty 88 / Hours 58 / RO 101 / Attendance 89 / Status 99 px), search `mara`→1, `gel`→5, `reye`→1, `zzz`→0 with the empty state, no page-level overflow (the table scrolls inside its card when narrow). Screenshots: `.qa-track-desktop.png`, `.qa-dir-desktop.png`, `.qa-track-mobile.png`.

### Revision: Tracking now reads the live crew roster

- `app.js` — the hardcoded `TRACKING_PEOPLE` array is gone. `renderTracking()` renders from `directoryGroups`, the same in-memory roster the Crew Directory uses (filled by `fbApply()` from the single `crew-scheduler-availability-v1` `on('value')` listener, with the same per-group `order` sorting). Group banners, per-group "N people" counts and the header pill (`directoryTotalCount()`) therefore always agree with the directory, and `fbApply()` re-renders Tracking whenever the roster changes (guarded by `trackingReady`, set the first time the view opens) so adds, edits and removals appear live. Role-group slots are matched to `directoryGroups` by role, so the fixed `TRACKING_SAMPLE` metrics attach by row position — no crew name exists in code any more. Rows without a first name show the directory's em-dash placeholder.
- Unchanged: the metric columns (Duty Count, Hours, RO / Absence, Attendance, Status) are static sample values; opening or searching Tracking performs no database write, and no schema, schedule, availability or directory logic was touched.

Verified with a mocked live roster (`.qa_live.py`, 30 assertions, 0 failures, 0 console errors) at 1440px and 390px: Tracking's group order, banner counts (`3/2/4 people`), every nickname/first/last row and the header pill (`9 names`) are byte-identical to the Crew Directory snapshot; all 9 rows carry the static metric columns and a status dot; search on live data gives `mara`→1, `gel`→2, `garcia`→1, `zzz`→0 with the empty state and the "N of 9 names" pill; pushing an add (URSULA) and a removal (PIA) through the app's own listener updates the rows, banner counts and pill without a reload, and the Crew Directory then shows the same result; opening Tracking wrote nothing to the database; no page overflow. Screenshots: `.qa-live-desktop.png`, `.qa-live-mobile.png`.

### Revision: Tracking columns trimmed to Duty Count / RO / Absence / Status

Removed the static **Hours** and **Attendance** columns from the Tracking table at the user's request; the remaining columns are Nickname, First Name, Last Name, Group, Duty Count, RO / Absence and Status.

- `index.html` — the `<thead>` now declares 7 columns and the empty-state row spans `colspan="7"`.
- `app.js` — `TRACKING_COLS` is 7, `TRACKING_SAMPLE` no longer carries an `hours` value, and the row template emits one cell per remaining column.

Verified at 1440px and 390px with a mocked live roster: header list is exactly `Nickname, First Name, Last Name, Group, Duty Count, RO / Absence, Status`, every crew row has 7 cells, both the group banner and the empty state span 7 columns, the live count pill and rows are unchanged, values still line up with their headings, and there is no page overflow — 0 console errors.

### Revision: Tracking status column removed

Removed the static **Status** column (and its green/grey indicator dot) from the Tracking table. The remaining columns are Nickname, First Name, Last Name, Group, Duty Count and RO / Absence.

- `index.html` — `<thead>` declares 6 columns; the empty-state row spans `colspan="6"`.
- `app.js` — `TRACKING_COLS` is 6, `TRACKING_SAMPLE` now holds only `{duties, ro}` pairs, the `trackingStatusCell()` helper and its cell are deleted.
- `styles.css` — the now-unused `.tracking-status` / `.tracking-status-dot` rules were removed.

Verified at 1440px and 390px with a mocked live roster: header list is exactly `Nickname, First Name, Last Name, Group, Duty Count, RO / Absence`, every crew row has 6 cells, the group banner and empty state span 6 columns, the live roster/count pill is unchanged, values still align under their headings, no page overflow, 0 console errors.

### Revision: Table performance and alignment pass

A rendering pass across every table view (Daily Schedule, Crew Directory, TA of Crew, Tracking) with no data or behavior changes — same columns, tokens, row actions and warnings.

- `app.js` — shared `rafThrottle()` / `debounce()` / `rosterHaystack()` helpers; the Directory and Tracking filters match against a per-row cached haystack (`row.__hay`, rebuilt only when the roster changes) instead of re-concatenating strings per keystroke; `crewPickDraw()` builds its rows in a `DocumentFragment` and inserts them with one `appendChild`; the Directory, Tracking and crew-picker searches are debounced (90 ms); a single rAF-throttled `refitColumns` handles resize for both fitted tables.
- `scheduler.js` (TA of Crew) — the search haystack is cached per person (`p.hay`), `#q` input is debounced (90 ms), and resize/ResizeObserver work goes through `fitGroupLinesSoon` (rAF-throttled).
- `styles.css` — scroll containers get `overscroll-behavior:contain`, `-webkit-overflow-scrolling:touch`, `contain:layout paint style` and `touch-action:pan-x pan-y`; sticky headers get an explicit stacking order (6, first column 8, sticky first body cell 3), `background-clip:padding-box` and `will-change:transform`; the four table cards are paint-contained so sticky paint cannot leak past their rounded frames; name/number cells use `overflow-wrap:normal` so they never reflow mid-scroll.

Verified in Chromium at 1440×900 and 390×844 against a mocked live roster — 30 assertions, 0 failures, 0 console errors: fast typing filters and restores correctly in all four searches (Daily Schedule `#q`, Crew Directory, Tracking, crew-picker), row clicks still open the TA preview and the picker, sticky headers sit flush at the scroll edge with opaque backgrounds, scroll regions stay isolated with no page overflow, live roster changes still propagate, and `contain`/`will-change` introduce no clipping or shadow artifacts.

The same pass was applied to the plain `crewApp/` directory table (`app.js` search debounce, `styles.css` scroll containment and sticky-header crispness); verified at both widths with 0 console errors.

### Revision: Tracking column widths no longer creep on resize

Reported: shrinking the window made the Tracking columns progressively wider. Cause — `fitTrackingColumns()` measured live DOM cells with `scrollWidth` and then wrote that measurement back onto the table as `width`/`maxWidth`. Because the columns are percentage-based inside a fixed layout, each measurement included slack the table had already distributed, so every resize fed its own output back in and the columns grew a little each time. The Directory never had this loop because it measures text with a canvas and never reads layout.

- `app.js` — `fitTrackingColumns()` now works exactly like `fitDirectoryColumns()`: a canvas measures the header labels (`800 10px`, `letter-spacing .6px`) and every cell value (13px desktop / 12px mobile, with the nickname carrying +16px for the tracking dot), the result is floored by the same per-column minimums the design uses, and fixed pixel widths go into a generated `<colgroup>`. The table's contract is now the directory's: `minWidth` only — no forced `width` and no `maxWidth`, so it fills the card when there is room and scrolls inside its own region when there is not.
- `styles.css` — `#trackingCard .directory-table` is back to `width:100%` (was `width:auto`), matching the Crew Directory.

Verified in Chromium with 20 live roster names: 18 viewport changes (1440 → 320 → 1440) produce **identical** colgroup values (`130/106/122/76/98/106px`) at every width — nothing grows — and the same viewport width always reproduces the same geometry. The table never exceeds its scroll container, the page never overflows horizontally at any width, and repeated 330↔360px cycles leave the narrow layout byte-identical. Directory widths are unchanged by the same cycles, the roster and search still behave, 0 console errors.

### Revision: Crew Directory and Tracking use the TA of Crew column-width logic

The two other roster tables now size their identity columns exactly the way the TA of Crew table does: fixed pixel widths written into a generated `<colgroup>` — **116px** for Nickname and **155px** for First Name and Last Name — with the table filling the card around them.

- `app.js` — `IDENTITY_COLS = [116, 155, 155]` is the single source of the three widths. `fitDirectoryColumns()` and `fitTrackingColumns()` now write that constant instead of measuring names on a canvas, so the widths are exact, identical across tables and completely immune to resizing (the previous measurements could not agree to the pixel, and the tracking table could not be measured at all while it was hidden). Tracking's own columns keep fixed floors too — Group 62px, Duty Count 96px, RO / Absence 100px — so none of their headings truncate. Each table ends with a content-free slack column, which is how a `table-layout:fixed` table keeps its fixed columns intact while still filling the card.
- `index.html` / `app.js` — the Crew Directory table gained a matching spacer `<th>`/`<td>`; its group banner and empty state span 4 columns. Visible content is unchanged: three name columns, same rows, same actions.
- `styles.css` — the spacer cells are line-free, and Tracking's functional columns stretch to the right of the fixed identity widths.

Verified in Chromium at 1440×900 and 390×844 with a mocked live roster (22 assertions, 0 failures, 0 console errors): Nickname/First Name/Last Name measure 116/155/155 in **all three** tables, the three columns start at the same x on all three, no header or cell text is clipped, both tables still fill the card at desktop widths with no sideways scroll and no page overflow, the widths are unchanged after nine viewport resizes, the Directory search, spacer cells and row-click preview all still work, and TA of Crew itself is untouched. On a phone the fixed columns are wider than the card, so, exactly like TA of Crew, the table scrolls inside its own region instead of shrinking the name columns.

### Revision: name columns keep their minimum width and fill the card

The previous revision pinned the three name columns at exactly 116 / 155 / 155px and parked the leftover width in a trailing spacer column, which showed up as an empty white band on the right of the Tracking table on wide screens.

- `app.js` — the fitters now write only the 116 / 155 / 155 floors for the identity columns (plus Group 62px, Duty Count 96px, RO / Absence 100px in Tracking) and set the table to `width:100%`. The extra width is distributed across the real columns rather than being left in a spacer, so both tables span the card exactly.
- `app.js` / `index.html` — the spacer `<th>` / `<td>` and their `colspan="4"` banner and empty-state cells were removed; the Directory is back to three name columns.
- `styles.css` — spacer rules deleted; `#trackingCard .directory-table` is `width:100%` again.

Verified in Chromium at 1920, 1440, 1024 and 390px with a mocked 12-name roster (30 assertions, 0 failures, 0 console errors): the gap between the last column and the right edge of the scroll region is **0px at every desktop width**, no header or cell text is truncated, no table needs a sideways scroll above 640px and the page never overflows, Nickname starts at the same x on all three tables, no column ever falls below its 116 / 155 / 155 minimum, and a 640 → 1920 → 640 sweep shows the columns growing smoothly from the minimum and shrinking back to it. Below 640px the tables are wider than the card and scroll inside their own region, as TA of Crew does.

### Revision: Tracking Group column removed

The static **Group** column was removed from the Tracking table at the user's request. The remaining columns are Nickname, First Name, Last Name, Duty Count and RO / Absence.

- `index.html` — the `<thead>` declares 5 columns and the empty-state row spans `colspan="5"`.
- `app.js` — `TRACKING_COLS` is 5, the row template no longer emits the group cell, and the column floors are now just Duty Count 96px and RO / Absence 100px.
- `styles.css` — the unused `.tracking-group-cell` rule was removed and the right-alignment selector for the numeric headings moved from `nth-child(n+5)` to `nth-child(n+4)`.

Grouping is unchanged where it belongs: the role banners (CC / GEL / CREW) still divide the rows, and typing a group name in the search box still filters the roster — only the redundant per-row column is gone.

Verified in Chromium at 1440px and 390px with a mocked live roster: the header list is exactly `Nickname, First Name, Last Name, Duty Count, RO / Absence`, every crew row has 5 cells, the values line up under Duty Count and RO / Absence, the group banner and empty state span 5 columns, the numeric headings are right-aligned, the roster count and rows are unchanged, the table still fills the card with no white band on desktop, there is no page overflow, group search still filters, and the Crew Directory (3 columns) and TA of Crew (11 columns) are untouched — 21 assertions, 0 failures, 0 console errors.

### Revision: Tracking shows the earliest live RO date

The **Absence** half of the RO column was removed, and **RO** now shows each person's earliest active Request Off date read from the database instead of a sample number.

- `request-off.js` — new read-only `earliestDate(personKeys)` on `window.CrewRequestOff`: it walks the active-date map (`crew-scheduler-request-off-v1`, already filtered to today-or-later and already matched case-insensitively) and returns the earliest `YYYY-MM-DD` across one or more person keys, or `''`. The existing `has()` now shares the same case-insensitive lookup. Nothing new is written to the database.
- `app.js` — `TRACKING_SAMPLE` became `TRACKING_DUTIES` (duty count only, still a static sample); the last column is rendered by `trackingEarliestRO(row, role)` through `earliestDate()`, as `MM/DD/YYYY` with an `Earliest Request Off: …` tooltip, or a muted `—` when the person has no request. The Request Off subscription now also re-renders an open Tracking view, so a newly filed or expired request updates the cell live.
- `index.html` / `app.js` / `styles.css` — the header is `Nickname, First Name, Last Name, Duty Count, RO` (`TRACKING_COLS = 5`), the empty state spans 5, and the RO cells get a `.tracking-ro` style (tabular numerals, no wrap, left-aligned since they are dates).

Verified in Chromium at 1440px and 390px with a mocked roster and a mocked Request Off branch (28 assertions, 0 failures, 0 console errors): with three future requests the **earliest** date wins, an expired date is ignored in favour of the next live one, a lower-case key in the database still matches, a person with no request shows `—`, the tooltip names the reason, duty counts still render, every row has 5 cells, the banner/empty state span 5, nothing overflows, a request filed while the view is open appears without a reload, and the Crew Directory is untouched.

### Revision: "N people" banner count aligned across all three tables

The group-name text already lined up across the Crew Directory, TA of Crew and Tracking, but the right-hand **"N people"** count did not: the Directory and Tracking banners inherited the width of their table `<th>` (which stretches to the whole table), so the count sat slightly inboard of where TA of Crew put it — and on a phone it drifted off the visible edge entirely.

- `app.js` — new shared `fitGroupLinesFor(scopeSelector)` sizes every group banner line from its own scroll viewport, using the exact formula TA of Crew already used (`viewport.clientWidth − 20`). It runs from `renderDirectory()` and `renderTracking()` and on resize (rAF-throttled), so both tables now match TA of Crew instead of computing their own width.

Verified in Chromium at 1440, 1024 and 390px with a mocked roster: the count's distance from the right edge is **identical in all three views** (18 / 18 / 18 px at every width — previously 15 / 18 / 15 on desktop and 8 / 18 / 8 on a phone). Cycling Directory → TA → Tracking four times never moves it, all three put it on the same x, and after a resize sweep (1200 → 390 → 1440) it returns to the same pixel and stays equal across the three. 7 assertions, 0 failures, 0 console errors.

### Revision: count badge colour matched across the three views

The "N names" badge on TA of Crew rendered at `#18181b` (the page's near-black ink) while the same badge on the Crew Directory and Tracking rendered at `#3f3f46` (the muted `ink-2` used by the other secondary text). The TA pill had no `text-*` utility, so it inherited the inherited body colour instead.

- `styles.css` — one rule now sets the count badge's colour for all three views (`.pill`, `#directoryCount`, `#trackingCount` and the shared `.directory-count / .pill / #tableBadge` set) to `#3f3f46`. The TA pill's own border/background rule is unchanged.

Verified in Chromium at 1440px and 390px: all three badges resolve to `rgb(63, 63, 70)` with the same weight and size — no view is darker than the others. Titles still use the full ink tone and subtitles still use `ink-3`, so only the badge changed. 8 assertions, 0 failures, 0 console errors.

### Revision: Delete Item is a mode (trash icons appear on request)

On a phone, deleting an item meant opening a header's ⋮ menu → **Delete Item**, which listed every item under that header in a submenu. With many items the list scrolled inside the menu, and the first touch-scroll dismissed the menu instead of scrolling it, so the last item could not be reached.

- `app.js` — **Delete Item** now works exactly like **Move Item**: choosing it puts that header into a delete mode, where every row under it reveals a trash button in the left gutter (the same slot the 6-dot drag handle uses, so the two never collide and no text is covered). The header shows a **Done** button, and Done or Escape ends the mode. The buttons do not exist at any other time, so the schedule stays clean. Tapping one calls the existing `deleteRow()` with the usual confirmation and warning behaviour, and the mode stays on after a delete so several rows can be removed in a row. Starting Move Item cancels delete mode and vice-versa. The nested item list and its `delitem` branch were removed; the menu is back to its five header actions (**Rename Header, Add Item, Move Item, Delete Item, Delete Group**) with nothing to scroll inside it.
- `styles.css` — `.row-del-btn` is a 24px target, muted grey at rest, red on hover/press/focus-visible, with `touch-action: manipulation`, so it never captures a scroll gesture.

Verified in Chromium at 1440px and 390px with touch emulation: no trash icons by default; the menu lists the original five actions with no inner scrolling; choosing Delete Item reveals one button per row under that header only, all in the left gutter, plus Done; a single tap opens the confirmation; cancel keeps everything; confirm deletes exactly one row; the mode survives so the next row can go too; Done and Escape both clear the icons; Move Item still shows handles with no trash and cleans up on Done; no page overflow. 34 assertions, 0 failures, 0 console errors.

### Revision: Tracking — last rest day dialog and a live duty count

Tracking rows are now actionable: clicking one opens **Last rest day**, a dialog that records the date the crew member was last off duty. That date is written to its own database branch and the Duty Count column is derived from it, so the count is the same on every screen and survives a reload.

- `rest-days.js` (new) — `window.CrewRestDay`, reading **and writing** `crew-scheduler-rest-day-v1/{GROUP|NICKNAME|LASTNAME} = 'YYYY-MM-DD'`. A separate branch from `crew-scheduler-request-off-v1`, so the two apps can never clobber each other. Only the date is stored; the duty count is never persisted, because a stored counter goes stale the moment a rest day moves.
- `app.js` — `trackingDutyCount()` replaces the old `TRACKING_DUTIES` sample list. Each Tracking row is a button (`tabindex`, `role="button"`, dotted-underline count) that opens the dialog. The dialog prefills the saved date (or today), caps the field at today, previews the count live as the date changes, and warns — never blocks — from the 7th consecutive day on. Save writes the date, Clear removes it, and both repaint the table. The listener repaints Tracking when another screen changes a rest day.
- `index.html` — the dialog markup (`restOverlay`, `restDate`, `restDuty`, `restWarn`, Save/Clear/Cancel) and the `rest-days.js` script tag.
- `styles.css` — clickable-row affordance, the amber 7th-day treatment on the count, and the dialog's date field.

**Counting rule:** duty count = whole days from the last rest day to today, **counting the rest day itself as day 1**. Last rest 11/25 with today 11/29 gives **5** (25, 26, 27, 28, 29). Reading the example in the request as an inclusive count, this is the safe direction for a 7-day rule: it flags the 7th day one day early rather than one day late. If you would rather count from the day *after* the rest day (11/25 → 11/29 = 4), that is a one-line change in `CrewRestDay.dutyCount`.

Verified in Chromium at 1440px and 390px against a mocked roster and mocked rest-day/Request Off branches: counts come from the database (8 days for a rest day 7 days ago, 4 days for one 3 days ago), a lower-case database key still matches, a person with no record shows a dash rather than a fake number, the tooltip names the rest day, clicking a row opens the dialog and prefills it, the preview and the 7th-day warning update live, future dates are blocked, Save writes `['crew-scheduler-rest-day-v1/…', date]`, the table and the warning update immediately, Clear writes a removal and the row returns to a dash, Cancel and Escape close without writing, and the Crew Directory is untouched. 52 assertions, 0 failures, 0 console errors.

### Revision: Tracking uses the app's own date picker, not the browser's

The **Last rest day** dialog was the one control in Tracking still handed to the browser: its date was a raw `<input type="date">`, so it opened the native picker and drew the native calendar icon.

- `app.js` — the shared date picker now honours the field's own `min`/`max`: days outside the range are rendered disabled, exactly like the native field behaved, and opening the calendar centres on the current value (falling back to `max`, then `min`). A wrapped field also takes its label from its own `<label for=…>` (`aria-label` on the visible button), and the dialog refreshes the control with the new `UI.refreshDate()` after it sets `max = today`.
- `index.html` / `styles.css` — the field carries `ui-date`, so it gets the custom calendar; the old `.rest-date-input` height/padding rule is reduced to a width constraint so it cannot fight the picker button.
- `app.js` (dialog) — focus and validation now target the visible control rather than the hidden input.

Data is untouched: the native input stays in the DOM as the value store, still holds `YYYY-MM-DD`, and Save writes the same `crew-scheduler-rest-day-v1` key.

Verified in Chromium at 1440px and 390px: the Tracking view and its dialog contain **no visible native control**; the date renders as a labelled button showing e.g. "Fri, Nov 27, 2026"; clicking it opens our calendar, not the browser popup; **every day after today is disabled and no earlier day is**; picking a day writes a 10-character `YYYY-MM-DD` value, moves the label, and recomputes the duty preview; Save writes the same branch and the table updates; the schedule's own picker still opens, picks, and survives a re-render with its label in step. 34 + 6 assertions, 0 failures, 0 console errors.

### Revision: selected states are outlines, not blue fills

The chosen calendar day was filled solid blue, which also fought its own label (the day number stayed dark on a dark blue block) and clashed with the app's ink palette. The same filled treatment was used for selected dropdown options.

- `styles.css` — one rule now draws every selected state as an outline instead of a block: a 1.5px inset ink ring on a transparent background, with the label at full ink weight. It covers the calendar day (`.ui-cal-day[aria-current="date"]`, `.ui-cal-day.is-selected`), the shared popup options (`#uiPanel … [aria-selected="true"]`) and the crew picker list, so no popup can be styled differently. Hover keeps the ring and adds the soft grey wash; a `forced-colors` rule swaps the ring for the system highlight.
- `app.js` — the calendar day now carries an explicit `.ui-cal-day` class (the previous selector in this build did not match the element, which is why the old fill appeared to be the only style) and marks the chosen day with `aria-current="date"`; keyboard focus lands on that day. The option template no longer carries `aria-selected:bg-blue-50 / text-blue-700`, which Tailwind's injected stylesheet would have kept painting over the app's rules.

Verified in Chromium at 1440px and 390px: the schedule calendar, the Tracking (Last rest day) calendar and the TA time dropdown all show the selection as a transparent cell with an ink ring, the day number is dark and bold (contrast is now readable), no blue value survives anywhere in an open calendar or dropdown, and no console errors or overflow appear. 18 assertions, 0 failures.

### Revision: Tracking toolbar is down to the count and the search box

The view carried a ⋮ menu whose only item, **Static sample data**, announced that Tracking was showing a sample. Tracking has read the live roster, the live Request Off branch and the live rest-day branch for several revisions, so the item was describing something that was no longer true.

- `index.html` — the ⋮ button, its `trackingMenuPanel`, the `btnTrackingStatic` item, the `trackingStatus` live region and the now-empty right-hand toolbar cluster are removed. The count and the search box keep the full toolbar width.
- `app.js` — the menu controller (`setTrackingMenu`), its click/Escape/outside-click listeners and the 4-second status toast are deleted, along with the dead `els.trackingStatus` reference.
- `styles.css` — `#btnTrackingMenu` dropped from the header button-size rule.

No behaviour that remains changed: the search box still filters on the same 90 ms debounce, the five columns are untouched, rows still open the **Last rest day** dialog with the custom picker, and the duty count / Request Off reads are the same.

Verified in Chromium at 1440px and 390px: no ⋮ button, no menu element, and no "static"/"sample" text anywhere in the card; the toolbar contains no buttons except the search box; filtering by nickname narrows the table to one row and clearing restores both; the header still has 5 columns; the dialog still opens with the app's own date picker. 24 assertions, 0 failures, 0 console errors, no overflow.

### Revision: First Name and Last Name hidden on Tracking

The Tracking table now shows **3 columns**: **Nickname**, **Duty Count**, and **RO** — First Name and Last Name are omitted from both the table header and rows while remaining intact in Crew Directory and TA of Crew.

- `index.html` — `#trackingTable` header updated to `Nickname`, `Duty Count`, `RO`; `#trackingEmpty` `colspan` updated from `5` to `3`.
- `app.js` — `TRACKING_COLS = 3`, `TRACKING_IDENTITY = [IDENTITY_COLS[0]]` (keeping the 116 px Nickname floor shared with Crew Directory and TA of Crew), `fitTrackingColumns()` sizes the 3 `<col>` elements (`[116, 96, 104]`), and `renderTracking()` emits only Nickname, Duty Count, and RO cells. Search continues matching against the full per-row haystack (`rosterHaystack`), and clicking a row still opens **Last rest day** with the person's full label.
- `styles.css` — updated `#trackingCard .directory-table thead th:nth-child(n+2):not(:last-child){text-align:right}` so the **Duty Count** header (now column 2) stays right-aligned over `.tracking-num` cells, and removed the duplicate `last-child` line.

Verified in Chromium at 1440×900 and 390×844: Crew Directory still shows Nickname / First Name / Last Name; Tracking shows only Nickname / Duty Count / RO (3 `<col>`s, 3 cells per row, `colspan="3"` on group banners and empty state); Duty Count header and cells are both right-aligned; searching by hidden last name still finds the row; clicking a row still opens Last rest day with the custom date picker; 28 assertions, 0 failures, 0 console errors, no overflow.

### Revision: Last rest day opens blank by default

When a crew member has no saved rest day yet, opening **Last rest day** leaves the date field blank instead of pre-filling today's date.

- `app.js` — in `openRestDay()`, `field.value = recorded || ''` (previously `recorded || today`). If a date is already recorded in `crew-scheduler-rest-day-v1`, it still pre-fills that saved date; otherwise the picker displays `Pick a date`, `restHint` is blank, `restDuty` displays `0 duty days` (`Pick the last day this person was off duty.`), and the calendar opens on the current month with no day selected and future days disabled.

Verified in Chromium at 1440×900 and 390×844: recorded rows still show their saved date and Clear button; unrecorded rows open blank (`""`, `Pick a date`, `0 duty days`, no Clear button); clicking Save while blank does not write to DB and focuses the picker button; opening the calendar shows no pre-selected day; picking a date populates `YYYY-MM-DD`, updates the preview, and saves to DB. 28 assertions, 0 failures, 0 console errors, no overflow.

### Revision: Version v1.0.1 and restore snapshots

Both apps now carry explicit versioning (`v1.0.1`) in code, UI, and workspace restore snapshots under `/home/user/versions/v1.0.1/`.

- `boot.js` & `app.js` — `window.APP_VERSION = 'v1.0.1'` and `#appVersion` synced on startup.
- `index.html` — subtle `Version / v1.0.1` footer pinned at the bottom of the navigation sidebar (`#sidebar`).
- `/home/user/versions/` — contains `v1.0.1/src/`, `v1.0.1/crewApp/`, `manifest.json`, `CHANGELOG.md`, and `revert.sh` for clean one-command rollback to any saved version.

Verified in Chromium at 1440×900 and 390×844 across both `src` and `crewApp`: `window.APP_VERSION === 'v1.0.1'`, `#appVersion` visible with no clipping/overlap, Tracking 3-column layout and blank default Last rest day preserved, Request Off tab works, 16 assertions, 0 failures, 0 console errors, no overflow.

### Revision: Schedule Range, Sequential Day Gating, and Real-Time 7th-Day Monitoring

Daily Schedule now operates as a sequential multi-day scheduling workflow saved to Firebase (`crew-scheduler-schedules-v1`), feeding live rest-day and 7th-consecutive-duty-day monitoring across Daily Schedule and Tracking.

- `schedule-store.js` (`window.CrewScheduleStore`) — manages `crew-scheduler-schedules-v1/range` (`start`, `end`) and `crew-scheduler-schedules-v1/days/{YYYY-MM-DD}` (`header`, `rows`, `plotted`, `completed`), enforces sequential unlocking (`isUnlocked`, `firstUncompleted`, `blockingDateFor`), and computes `priorStreakBefore`, `projectedDuty`, and `trackingStatus` in real time.
- `index.html`, `styles.css`, `icons.js`, `app.js` — added the Schedule Range bar (`#scheduleRangeBar`, `#btnScheduleRange`, `#scheduleDayStrip`, `#btnCompleteDay`), the Schedule Range modal (`#rangeOverlay`) with Start Date / Number of Days (min `1`, any max) / End Date synced via custom `.ui-date` pickers, per-date drafts (`CrewKV`), retroactive editing of completed days (`Save Changes`), real-time streak badges (`.streak-pill` / `7th Day!`) in the crew picker, and 7th-day warning integration in `plotWarningList` + Tracking.

Verified in Chromium at 1440×900 and 390×844: fresh prompt requires setting a range first; minimum 1-day range and 5/8/15-day ranges work; Day 2 stays locked until Day 1 is saved & completed; resting a crew member on Dec 1 sets Dec 1 as last rest day so Dec 2–4 = 3 duty days, and resting on Dec 5 resets last rest day to Dec 5; plotting a 7th consecutive duty day shows `7th Day!` in the picker, triggers the warning-only confirmation, and flags amber in Tracking; retroactive edits on a completed earlier day (Dec 3) immediately recompute downstream streaks; zero console errors, zero page overflow. 27 assertions, 0 failures.
