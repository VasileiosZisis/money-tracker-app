# CashContour — Native Mobile Design Specification

**Status:** Phase A accepted by the owner at `a015d644349548d662abda388a68285bff5923fb`. The owner approved the original design on 10 December 2026, the refinements on 11 December 2026, and the final polishing corrections after the second physical Android review. The final physical Android review of `b2a56f3` recorded all eight checklist items as satisfactory. The owner approved the conditional amount inspection fallback and authorized Phase B, which is in progress.
**Canonical repository path:** `docs/MOBILE_DESIGN_SPEC.md`  
**Milestone:** Phase A — Design foundation and navigation, within native feature parity  
**Target:** Shared Android/iOS application; Android-first verification

## 1. Purpose, authority and scope

Define the mobile visual language, navigation, workspace compositions and interaction conventions agreed during owner design reviews. This is the native companion to [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), not a replacement for the existing financial product specification or a claim that the designs have been implemented.

Read this specification together with, and respect the precedence defined by, [AGENTS.md](../AGENTS.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [TECH_DECISIONS.md](TECH_DECISIONS.md), [PRODUCT_SPEC.md](PRODUCT_SPEC.md), [ROADMAP.md](ROADMAP.md) and [MOBILE_FEATURE_PARITY_PLAN.md](MOBILE_FEATURE_PARITY_PLAN.md). Existing financial, ownership, authentication, validation and compatibility rules are authoritative. Raise conflicts rather than silently changing product semantics. This document describes the intended native experience; the installed Android MVP remains the current production baseline.

The owner has selected the major design directions in sections 2–10 and approved the refinements following physical Android review of Phase A at `d833ea02b81ecf644ae71bcce9e505b749b9af53`. The latest refinements supersede conflicting earlier native visual proposals, not financial or architectural rules. Detailed defaults and suggested dimensions are consolidation targets subject to native validation. Sections 11–12 distinguish requirements, acceptance evidence and remaining implementation choices. This document does not authorize implementation of all parity phases at once, new API contracts, production release, migrations, infrastructure changes or spend.

### Product intent

CashContour is a calm, manual-first personal finance workspace. The user should be able to understand their position, record a transaction quickly, manage classifications and expected commitments, and investigate their financial history. Prefer clear amounts, compact grouped cards, visible primary controls and explainable financial context to decorative charts, unnecessary steps or hidden primary metrics. Do not present CashContour as a bank, budget/envelope system, or automatic financial advisor.

## 2. Application shell and navigation

### 2.1 Final navigation decision

The latest owner-directed hybrid navigation **supersedes all previous four- and five-destination tab arrangements, offset Add proposals, and the top-right profile button**. Retain the B2.2 Sculpted centre visual treatment for the raised Add action, not the original tab arrangement.

```text
┌─────────────────────────────────────┐
│ ☰  Workspace title      Dec 2026    │  Collapsible top bar
│                         21 days left│
├─────────────────────────────────────┤
│                                     │
│ Workspace content                   │
│                                     │
├───────────────╮     ╭───────────────┤
│ Dashboard     │  +  │      Insights │  Persistent bottom bar
│               ╰─────╯               │
└─────────────────────────────────────┘

Left drawer, in vertical order:
  Authenticated account image + name
  Transactions
  Categories
  Planned
  Settings
```

- Dashboard is the default authenticated workspace. Insights is the other bottom destination. Add is an action, never a selected tab or a destination history stack.
- The global Add always opens Add Transaction directly, defaulting to Expense, regardless of origin (including Categories, Planned and Settings). Local Add category and Add planned item are separate, explicitly named actions.
- The global top bar has hamburger and workspace title on the left; current account-local month/year and days left stacked on the right, in one compact row by default. Adapt to two rows at constrained width/large text rather than clipping. Context follows the web date convention: calendar days after today, not the forecast divisor including today. It remains current even when a workspace displays historical/future data, updates at account-local rollover and confirmed time-zone change, and uses the fictional clock only in preview. Reuse trusted account date context; do not use device calendar as financial authority. Hide smoothly on downward content scroll and reveal promptly on upward scroll at any scroll speed, using accumulated distance/hysteresis. Keep accessible on entry, short/empty/loading content and when focus requires it. Never destabilize the scroll offset or create synthetic scroll feedback by changing layout; preserve safe areas, OS status bar and stationary bottom bar. Workspace controls scroll naturally and are not part of the global bar.
- Drawer opens from the left over the current workspace. Show the authenticated account photo and name, with initials or neutral avatar fallback. Never invent identity or infer ownership from a display name/email. Confirm identity field availability and use minimal verified account data (the current `/api/v1/me` contract is preferences/dates only). Do not expose credentials or expand auth contracts just for a mockup.
- Drawer ordering is Transactions, Categories, Planned, Settings. Use a flush-left sliding surface, distinct account area, left-aligned outline icons and labels, subtle selected accent, not centered rectangular buttons. Place a separate X control in its header, outside the link list. Animate open/close and scrim; swipe right from the left edge to open and swipe left on open drawer to close, with finger-following movement and sensible cancel/settle. Support tap hamburger, selection, outside tap, X and native Back. Around 250ms is a starting point for tap transitions; reduced motion respected. Resolve gesture conflicts with Android system Back and chart/vertical scrolling; keep accessible alternative controls, contain focus while open and return it appropriately. When a drawer destination is selected, neither Dashboard nor Insights is selected in the bottom bar.
- Bottom bar remains visible on all six root workspaces; symmetric Dashboard / raised circular Add / Insights. Use the approved fitted sculpted notch (option A): continuous curved cutout coordinated with the raised circular Add, common center, compatible radii and consistent clearance, not an independent semicircle/rounded rectangle approximation. Neutral card surface, subtle continuous border, restrained elevation, teal primary Add, four-panel Dashboard outline icon and consistent Insights icon, visible destination labels and a softly rounded accent behind the selected Dashboard or Insights icon. Use shared vector geometry or equivalent; validate actual rendered alignment. Keep the Add accessible name explicit (Add transaction); retain the reviewed visible Add caption unless owner/device review finds a reason to remove it. The notch must not obscure content or touch targets.
- Full-screen transaction creation/editing and nested detail/editor/review flows use contextual Back/Close, not the global drawer/bottom bar. The main Settings page itself is a root workspace and keeps both global navigation areas (supersedes the earlier nested Settings proposal).
- Preserve independent workspace periods, filters, selected sections, and list/scroll positions where practical. Back from nested screens returns to the originating context; Add save returns to the origin and refreshes affected data without forcing a different period or clearing filters. If a changed record does not match the current view, explain rather than silently changing the filter. Back dismisses a keyboard/sheet/drawer before leaving its parent; protect dirty forms and unresolved writes.
- User-facing root name is **Planned**, with **Monthly** for occurrences in a selected month and **Manage plans** for recurring templates. Categories is a standalone root destination, not a Settings subsection. Contextual links from Transactions, Add Transaction when classifications are unavailable, and relevant Insights states may open the same Categories workspace; preserve draft and origin on return.

## 3. Shared visual and interaction foundation

### 3.1 Brand and tokens

Inherit the existing CashContour palette, Inter UI typography and JetBrains Mono for monetary/high-signal numerical values. Use centralized native theme roles under `mobile/src/theme/`; extend missing roles from the canonical web tokens rather than hardcoding colors in feature screens. Solid backgrounds; no gradients, area fills for the approved clean line charts, background imagery or excessive shadows. The table is a reference snapshot, not an independent theme system.

| Role | Light | Dark |
|---|---|---|
| Background | `#edf2f7` | `#060c14` |
| Foreground | `#0b1220` | `#eef4fa` |
| Card | `rgba(255,255,255,0.96)` | `rgba(16,29,46,0.96)` |
| Primary | `#0f5264` | `#8fd8cf` |
| Primary foreground | `#f7fcfd` | `#04110f` |
| Muted foreground | `#526176` | `#aebacc` |
| Accent | `#cfe6e3` | `rgba(143,216,207,0.24)` |
| Border | `rgba(71,85,105,0.34)` | `rgba(148,163,184,0.30)` |
| Success | `#0e6b50` | `#7ddbb5` |
| Destructive | `#a61b12` | `#ff8c8c` |
| Warning | `#92570a` | `#ffd28b` |
| Chart 1–5 | `#0f5264`, `#b55432`, `#5274a5`, `#7a6aa6`, `#6b7c55` | `#8fd8cf`, `#f39a72`, `#8fb5e7`, `#b7a2e1`, `#adc68e` |

Use semantic colors for signed actual amounts and meaningful status; pair colors with labels, signs, icons or patterns. Primary actions remain teal for either financial type. Historical changes use neutral analytical colors, not automatic judgments. Support System (default), Light and Dark appearance, applied immediately and persisted as a device-local preference, independent of account time zone. Keep system status/navigation bars readable in each theme.

### 3.2 Layout and accessibility targets

Use a 4/8dp spacing rhythm, 16dp screen gutters, 16dp standard card padding/radius, 12dp compact inset padding/radius, 10dp controls, 12dp gaps between related cards and 24dp between major groups. Aim for 36–40sp hero money, 28–32sp major summaries, 20–22sp page title, 16–17sp card title, 16–20sp secondary money, 14–16sp ordinary labels/controls and 12–13sp metadata. These are starting targets, not rigid heights. Prefer at least 48×48dp effective touch targets (including header, calendar, filters and chart alternatives) and a 56dp raised Add circle. Adapt to larger text, long category names and currencies/amounts. Stack two-column panels when they would truncate. Do not shrink text to fit or disable accessibility scaling. Keep inline monetary strings (sign, currency symbol, grouping and decimals) on one logical line and prevent overlap. Reallocate width or move the entire value to its own line before offering the full amount inspection described in §3.4. Use JetBrains Mono for money/high-signal numbers, Inter for words such as Unavailable and No history. Account for keyboard, gesture and safe-area insets; reserve bottom content space so the nav/action does not cover the last row. Validate compact (~320–360dp) and larger (~390–430dp) phones, both themes, large text, screen readers and reduced motion.

### 3.3 Shared components and behavior

Reuse a root header/drawer/bottom action shell; card and inset card; financial row and status; month/range selector; segmented filters; searchable classification sheet; form field and amount input; keyboard-aware scrollable form with anchored primary action; detail and confirmation surfaces; chart with accessible numerical inspection; feedback/loading/empty/error components. Use the existing native components and query/session boundaries as a starting point, not parallel feature implementations. Select actual SDK-compatible navigation/chart primitives during implementation; no new dependency is selected here.

- Month selector: one enclosed compact control with integrated previous/next arrows and clear dropdown indicator; previous/next and tappable month/year selection, account-local default, explicit current month reset when useful, range restrictions from the applicable server contract. Do not conflate Dashboard Total Balance, monthly workspace selection and Insights ranges. Preserve state on filter reset.
- Classification selection: alphabetical and searchable, immediate selection/close, explicit None where optional; archived choices in historical filters, excluded in new-entry choices; preserve existing archived assignment when editing under server rules. Parent category changes clear an invalid subcategory, and type changes clear both. Independent historical subcategory filtering remains available with parent context. Do not add predictive matching, recent/frequent category ranking or category icon metadata in this milestone.
- Charts: follow §3.5. Exact numerical alternatives are mandatory; preserve distinct incomplete, zero, no history and unavailable states. Use numeric conversion for rendering only.
- Feedback: preserve draft on validation/server rejection; inline field errors and focus first invalid field, clear retry action for reads, no false zeroes during loading, neutral empty/no-history states. Busy writes prevent repeat submissions; only show success after authoritative confirmation. Explain uncertain outcomes and expose explicit reconciliation, not automatic retries. Use native accessible announcements; preserve keyboard focus and return focus from dialogs/sheets. Confirm destructive actions with concrete effect, and dirty form discard separately. No fake live financial actions in a design fixture.

### 3.4 Approved shared component variants (11 December refinement)

- Distinguish solid teal primary actions, restrained outline secondary actions, lightweight text links, icon-only controls, value selectors and unified segmented controls. Reserve destructive styling for consequential actions and provide accessible labels and disabled, loading, focus and pressed states. Keep large effective hit targets. Segment tracks form one control and stack adaptively when labels cannot fit.
- Text inputs use a recessed muted well, an outline with focus and error states, and a native caret. The centered amount uses the same well around an integrated read-only currency symbol and editable exact decimal string. Keep the muted `0.00` empty placeholder and omit selection icons.
- Selection controls use a distinct outlined button surface and a fixed paired up/down indicator that opens a selection sheet. Keep ordinary form label and value alignment. The Transactions type selector remains the shared segmented reference. Transactions classification selectors reserve different widths by label, center text within its region and stack when space or text scale requires it. The month stepper shares one outline with its integrated buttons.
- Compact standalone selectors, including Total Balance ranges and Transactions filters, center their visible outline within a separate touch target of at least 48×48dp. Use 6dp of visible padding on all four sides of the label and indicator. Let the outline grow with wrapping and accessibility text scaling. The stacked Total Balance range uses the available row width. The touch target stays within its own layout bounds. Labeled form selectors and integrated month steppers retain their existing dimensions, as do editable inputs, amount wells and multiline editors.
- Expandable financial rows retain their information surface and place an independent visual disclosure chevron at the trailing edge. The chevron points down when collapsed and up when expanded. Expose expanded state on the same accessible row action. Rows that navigate to another screen retain a right-pointing indicator.
- Standard outer cards provide separation, emphasized tinted insets highlight one important metric, neutral supporting insets group information. Inset surfaces need not have their own border/shadow. Retain canonical colors and fonts; use shared semantic tokens for contrast. Keep subtle dividers, not nested outlines everywhere.
- Financial rows use category-first labels, meaningful consistent outline icons (type/status rather than custom category art), signed amounts where applicable, secondary context and chevron for drill-down; full actionable row is tappable. Hide empty optional fields and separators. Status is compact icon/text with semantic color, not a badge for every label. Recovery and unresolved writes remain prominent; no reduction in safety affordances.
- Give an exact monetary amount the full row beneath the description and reclaim discretionary insets when needed. Preserve precision and accessibility text scaling. Only when the measured value still cannot fit, show a separate **View full amount** action alongside the single-line scrolling fallback. Open a focused detail sheet with the exact sign, currency and digits. If necessary, wrap at digit-group boundaries inside that sheet and preserve the original string for accessibility and clipboard use. Provide **Copy exact amount**, **Close**, native Back and focus return to the opener. Copy requires an explicit press. Mark copied amounts sensitive on Android and use local-only copying on iOS. The inspection action must be separate from any financial row tap.
- Searchable selection sheets have compact alphabetical rows, selected check, X and drag handle as appropriate; close immediately on selection except explicit confirmation workflows. Search keyboard opens on demand. Anchor the search field above the scrollable results in a sheet sized to the available keyboard-aware viewport. Changing the number of matches preserves the sheet position and search focus. Keep result taps active while the keyboard is open. Provide no-match state, keyboard/Back dismissal precedence and focus return. Use adaptive layout and accessible lists rather than oversized button stacks.
- Give forms a keyboard-aware scrolling viewport and a reachable primary action. Reveal the focused field when focus moves or the available viewport shrinks. Keep multiline Note editing and its caret visible. Dismissing the keyboard preserves the draft and returning from a picker does not reopen the numeric keyboard. On submission, focus the first invalid field. As input changes, clear or revalidate feedback for the affected field without shifting focus or hiding unrelated validation messages. The server remains authoritative.
- Display a confirmed financial success on the focused destination. Use the existing semibold heading, compact vertical spacing and screen gutters, with semantic success text and the accent surface. Keep it above the bottom navigation on workspaces and below the header on details. Let long text wrap at the system text size. Start the six-second display period on the destination and honor the Android accessibility timeout. Use a polite Android announcement and a queued iOS announcement without moving focus. An in-place receipt check can keep its inline feedback.

### 3.5 Approved financial chart system (11 December refinement)

Use a shared responsive vector or equivalent rendering layer; inspect locked Expo compatibility before selecting primitives. No dependency or rendering library is mandated. Clean lines (about 2–2.5dp), no area fill, subtle legible horizontal guides, labeled abbreviated monetary axes with locale-aware values, sparse date ticks, compact legends. Show markers for selected points, incomplete periods and isolated points. Avoid arbitrary smoothing that implies unobserved values. Never clip data or axis labels; support single-point, flat, zero, negative, missing and long-series states. Plot exact server-prepared data with numeric conversion for rendering only; no client-authoritative calculations.

- Total Balance uses adaptive labeled vertical range, includes a distinguishable zero line when values cross/touch zero; no forced zero baseline otherwise. Single-series chart inspection is compact inline; headline ending balance is stable. Bars use a zero baseline (diverging uses centered zero). Income/expense lines use semantic success/destructive tokens with labeled series; current incomplete Insights segment dashed with hollow markers and explicit actual-not-forecast legend. Dashboard cumulative daily series retains its distinct server-defined future-day rules.
- Tap/drag to inspect nearest eligible point, with selected marker and vertical guide; vertical page scroll must not be hijacked. Inline inspection for simple charts; fixed numerical panels beneath multi-value charts, no floating tooltip required or oversized permanent Inspect chart values button. Keep panel dimensions stable as selection changes; provide accessible period/value picker alternative and exact readable values (not abbreviated). Focus and drill-down preserve context.
- Centre horizontal-axis labels on the same positions as the data and touch targets. Measure labels at the system text size and show a non-overlapping subset when needed. Use abbreviated months and a separate year caption for one or two calendar years. Longer monthly ranges retain the year on each visible tick. Keep full month and year in inspection and leave every data point available.
- Composition: horizontal ranked shares with direct amount/percentage labels and neutral chart palette. Subcategories use parent-denominator bars. Vertical category trends: zero baseline, median reference dashed, current incomplete bar distinct (outline/pattern as well as color). Statistical range: observed min/max line, middle 50% range, median marker, exact labels, explicitly independent scales; handle coincident endpoints truthfully. Drivers and annual category changes: zero-centered common scale, signed values, absolute magnitude ordering; orange increases/blue decreases, not good/bad judgment. Annual positive paired bars share a scale within a metric, signed results use numerical presentation when needed. Never convert unavailable to zero.

## 4. Dashboard — approved balance-first composition

Root order (final owner correction places Monthly Spendings before Planning & Forecast):

| Group | Order / card |
|---|---|
| Overview | 1. Expanded Total Balance |
| Overview | 2. Monthly period selector (not applied to Total Balance) |
| Overview | 3. Monthly Snapshot |
| Overview | 4. Monthly Spendings |
| Outlook | 5. Planning & Forecast |
| Outlook | 6. Needs Attention |
| Activity | 7. Planned Items |
| Activity | 8. Recent Transactions |

All are card-based, with separate Monthly Snapshot and Planning & Forecast cards. No separate attention indicator in the global header. Use the approved compact expanded balance card: a real readable line chart, not a sparkline-only hero or initially collapsed/expandable plot. Subtle Overview, Outlook and Activity labels.

### 4.1 Total Balance

Prominent ending balance, completed-period context, independent range control (All time default), expanded clean line chart of monthly ending balances with no area fill, starting balance and signed net change, and access to manage balance adjustments. Preserve all supported ranges: current year through completed months; trailing 3/6/9/12 completed months; previous 1/2/3 full years; all time; custom inclusive month or full-year ranges. Exclude current/future months and incomplete years. Preserve carry-forward across inactive months and negative balances. Distinguish no completed history from a range without completed months. The headline remains the range ending balance when inspecting another point; show inspected month/value separately. Balance adjustments use dedicated management/add/edit/delete workflows, mutually exclusive; positive amount for strict completed month only. They are ledger-only, not transaction income, forecasts or bank balance. Use the existing product rules for adjustment fields and validation.

**Refinement:** Range selector in card header, compact chart with adaptive labeled axes, inline month/value inspection, grouped starting balance and net change in two adaptive columns, lightweight Balance adjustments row. Aim at normal ~390–430dp phone/default text to show the full Total Balance card, monthly selector and at least primary Snapshot figure in the opening viewport where height allows; never sacrifice chart readability or accessibility to force this target. Record measured viewport and any exception.

### 4.2 Monthly Snapshot

After the independent monthly period control, show Net left now as the primary actual result; actual income and expenses as supporting metrics; projected end-of-month net explicitly labeled as projected. Include cumulative monthly actual income and expense clean lines with accessible point inspection. Current-month data follows the existing cashflow series semantics (do not extrapolate expenses as actuals). Preserve server-defined historical and future-month behavior. Do not blend actual and expected money. Group income and expenses in compact adaptive supporting metrics; projected net is a neutral secondary value, not tinted like safe-to-spend. Use fixed inspection panel for cumulative income/expense, explicit incomplete/future context and ordinary Inter for unavailable values.

### 4.3 Monthly Spendings

Actual selected-month expenses only. Horizontal category bars, ranked largest first, with exact monetary amounts and share of the total; use the shared chart palette. Bars represent proportions, not budget utilization. Category rows expand into optional subcategory breakdowns (collapsed initially proposed); subcategory percentages clearly identify their parent denominator. Expanded subcategories use a neutral inset group without a separate border; lighter bars, exact amounts, parent share and lightweight drill-down. Put total expenses in header where space permits. Provide relevant month/category/subcategory transaction drill-down. Include archived classifications with activity, and meaningful no-expense states. Do not invent category-specific icons.

### 4.4 Planning & Forecast

All principal metrics visible, no expandable forecast-details section. Neutral outer card, restrained tinted safe-to-spend inset: large Safe to spend, daily and weekly safe-spend values side by side or stacked on narrow screens. Show combined Forecast remaining spend and confidence where applicable, without splitting forecast into reserved-bill/variable rows. Supporting visible panels: spending pace (current daily pace, usual daily pace and above/below/on direction with percentage); planned-income realization (actual received vs total planned, percentage and bounded visual progress indicator). Percentages above 100% must remain numerically visible. Explain unavailable/not-started states, confidence, remaining-day windows and planned income treatment. Show negative safe/daily/weekly amounts as returned; do not clamp them. Keep negative values semantic red on a neutral inset rather than making the entire card red. Daily/weekly and pace/realization can use adaptive two-column panels; all primary metrics remain visible. Show zero, positive, negative, unavailable, low/medium/high confidence and above-100% realization scenarios. Pending planned income affects projected net, never safe to spend. Refer to canonical forecast rules rather than duplicating computation.

### 4.5 Needs Attention

After Forecast. Read-only, neutral card with individual semantic icon/text status, calm all-clear state, warning/urgent signals where warranted. Preserve server urgency ordering, selection eligibility and maximum six signals; no automatic matching or correction. Above-usual pace explanation uses actual variable spend versus historical pace through today, excluding active planned-bill categories. Navigation to investigate is allowed where supported, but no implicit mutation.

### 4.6 Planned Items and Recent Transactions

Planned Items first: one card with two stacked groups (bills then income), pending/reserved amounts and active unhandled items only, with date, amount and explicit status. Show category-first with plan name still distinguishable as supporting text, aligning with the later owner choice for Planned. Tap opens the same monthly detail workflow as Planned; View all opens its Monthly view in the selected month. No duplicate inline financial action implementation. Distinguish no active items from all handled.

Recent Transactions next: compact date-grouped category-first rows (align with the final Transactions decision), optional subcategory/source, signed amount, relevant date and details link. View all opens Transactions with the selected month. Do not add a separate dashboard-wide total or substitute pending plans for actual transactions.

Phase C uses real authenticated planned state in a read-only Dashboard card.
The card directs owners to the web for handling until Phase D provides the
shared native detail workflow. Dashboard expense drill-down uses the existing
Transactions workspace, with separate All subcategories and No subcategory
choices. The Total Balance and monthly selection stay independent. A valid
range with no activity explicitly describes the carried balance. A failed
adjustment revision check displays the current record separately so the draft
can be resubmitted deliberately.

## 5. Transactions — approved record-management workspace

No monthly financial summary. Month navigation followed by permanently visible All/Income/Expense type, category and subcategory controls (not the earlier classification filter-sheet-only proposal). Natural scrolling: month and all filters scroll with list; no sticky filter area or fully sticky global header. Unified type segment and side-by-side category/subcategory selectors with adaptive stacking. Reset filters is a lightweight text action visible only when a filter is active. Searchable classification sheets include parent context for independent subcategory choices. Filter reset preserves month; type changes reset classifications, category changes reset dependent subcategory, and independent subcategory filtering works when no category is chosen. Historical archived categories remain selectable, labeled as archived. Maintain account-and-filter-bound cursor paging, explicit Load more, pull-to-refresh, no duplicate rows, and recovery when a cursor becomes invalid. Do not compute totals from incomplete pages.

Date-grouped cards, newest dates first, simple date headings outside cards without daily totals; consistent server row ordering within each date. Category-first row: category primary, optional subcategory and source combined on a compact secondary line with natural wrapping, optional short note cue, full note in detail, type icon and signed amount with semantic styling. Keep identifiers/labels legible even for long text. Tap opens dedicated read-only transaction details (amount/type, date, classification, source, full note, and linked-plan context where applicable). Visible primary Edit and secondary destructive Delete actions (not overflow-only); Edit opens reusable full-screen form; delete has explicit confirmation and explains applicable linked-occurrence effects. Preserve current archived assignments when allowed; handle stale edits, ambiguous writes and invalid relationships safely. On success refresh dependent views, retaining the original month, filters and position when possible. A contextual Manage categories link uses the standalone Categories destination. Pending write review remains prominent and can open the pending month with filters cleared for reconciliation, as the existing MVP does.

## 6. Add Transaction and shared transaction editing

Approved: complete single-screen form, grouped cards, large centered amount, native numeric keyboard with initial automatic amount focus, alphabetical category selection, simple Save button (no amount in button), and Save and return after confirmed success. Automatic focus is an owner choice; verify on compact devices rather than substituting a custom keypad.

| Order | Field / interaction |
|---|---|
| 1 | Header Add Transaction / Close |
| 2 | Expense / Income segmented control, Expense default |
| 3 | Large centered monetary input, account currency, positive decimal amount |
| 4 | Grouped classification/date card: required category, optional subcategory, required transaction date (today) |
| 5 | Grouped optional Source and Note, visible without expansion |
| 6 | Simple anchored Save expense / Save income action |

Type changes clear classification but retain amount/date/source/note. No automatic category selection or forced subcategory prompt. A missing category can route directly to an eligible picker or category management when none exists; preserve other fields when returning. Date defaults to account-local today even if opened from a historical workspace, with explicit calendar picker and absolute date visible alongside relative label. Preserve local-date validation and existing field limits (including Source/Note); do not infer currency from device locale. On keyboard open, ensure the focused field and Done/dismiss action are reachable; tapping a classification selector dismisses keyboard and opens picker directly. Use platform decimal entry and locale-aware normalization, not client float persistence. Save remains anchored and reachable above the open keyboard as well as when closed; scroll content independent. Use compact X close, integrated currency symbol, empty amount placeholder and inline label/value classification/date rows that stack adaptively. Selecting category/date dismisses numeric keyboard and opens sheet in one interaction; returning does not automatically reopen it. Search initially not focused. Source single line, Note multiline; focused field scrolls into view. Calendar sheet with month navigation and Use today (live calendar replacement remains Phase B).

Save confirms server result, closes entry, returns to originating workspace and announces brief success. No separate success/Done screen and no automatic Add another workflow. Edit reuses components with original field values, Save changes, explicit discard and stale-update protections. New entry remains Expense default on subsequent opens.

Phase B connects this form to the authenticated calendar, transaction history,
and shared write services. A transaction associated with a planned occurrence
retains its financial type. If the latest saved version acquires that
restriction while the form is open, accepting the latest version restores its
compatible classification and preserves the other draft fields.

Retain current durable receipt and interrupted-save protection. Confirmed rejection permits correction; uncertain outcome is not a failed transaction. Show pending type, amount, date and classification when available, offer safe same-input retry with original key or history review, and block an unsafe replacement until resolved. Never auto-retry ambiguous writes or discard a pending receipt when closing the form. Account switching/sign-out clears account-scoped visible draft/cache state while preserving required durable server receipt semantics. Existing production expense contract remains supported.

## 7. Categories — independent root workspace

Dedicated Categories destination in drawer (not Settings). Root header, explicit local Add category action and permanently accessible All/Income/Expense plus Active/Archived filters; default all active. Group rows by type, alphabetically within type, with category name primary and subcategory names secondary (owner preference). For long subcategory lists, wrap or show meaningful preview plus remaining count; do not make a count the only row label. Compact unified type/status filters; separate compact explicitly labeled Add category action on its own row (not integrated with status filters). Type group heading carries financial-type cue; generic folder icons on active rows, archive icon for archived rows, chevron; no custom icon field.

Tap a row for dedicated details/editor. Create and edit complete forms with category name, type (immutable for edit), and optional subcategory rows. Inline editable subcategory rows, inline add field/action, rename and stage removals together, then one atomic Save changes; use canonical sentence-case normalization and scoped case-insensitive uniqueness. Show staged removals with restore-before-save affordance; dirty close confirms discard. Archive/Restore are explicit lifecycle operations in a separate Category status card below editable fields; resolve dirty edits before lifecycle actions. Contextual management uses Back, no root navigation, preserves draft and refreshes choices without automatically assigning the newly created category. Archive preserves historical category relationships, hides category from new entry and keeps historical filtering. No category deletion introduced.

Subcategory removal is different: current schema uses `onDelete: SetNull` for transaction and planned-template subcategory relations. Confirm removal explains existing records remain but lose that subcategory assignment; never claim it preserves the full historical classification. Parent category remains. Preserve current legacy `Tag` / `tagId` mappings. Verify ownership and atomic effects server-side. Do not introduce schema migration to alter these semantics.

## 8. Planned — monthly commitments and recurring templates

Monthly opens first and manages occurrences in the selected month. Manage plans manages recurring templates. Keep the financial-type groups, handled items visible by default, compact pending totals, and category-first rows with Pending and Handled sections. Keep the plan name visible when different commitments share a classification. Place **Add planned item** immediately below the section selector in both views. The action scrolls with the workspace, opens the same recurring-plan form, and returns to the originating view, month and filters after creation. Global Add opens Add Transaction.

### 8.1 Monthly view

Monthly / Manage plans section control, selected month control, compact two-column pending totals card (bills to pay/reserved and expected income, adaptive stacking, optional pending counts), All/Bills/Income filter, Show handled items default on. Show bills first, then income, each with Pending then Handled subsections. Within pending, chronological due/expected day with stable tie ordering; within handled, consistent date ordering. Exact sort tie rules and historical eligibility follow existing server data. Never filter historical handled occurrences merely because a template is currently inactive. Present server-returned statuses (Upcoming, Due today, Overdue, Paid/Received, Skipped, Passed) with icon/text and semantic color. A past Passed item is not automatically paid or skipped. Do not imply future handling is allowed when server rules disallow it.

Category-first rows with plan name and subcategory combined as compact supporting text, natural wrapping, third line scheduled day/status; exact amount remains intact. Group Pending/Handled without hiding handled by default. Use meaningful status icons and calm semantic text. Pending amount is planned; handled rows show actual linked/generated amount prominently when available, explicitly labeled, with planned amount secondary if different; skipped rows retain labeled planned amount. If an authoritative historical planned amount is unavailable, do not fabricate one: label current recurring amount distinctly and omit unsupported difference. Details can show actual date, origin and comparison from authoritative data. Pending totals remain whole-month financial context, not totals of filtered/paginated rows.

### 8.2 Monthly details and actions

Shared detail screen from Dashboard and Planned; include selected month, classification, plan identity, scheduled date/amount, actual information and status when handled. Unhandled actions: primary Mark as paid/received opens confirmation form with actual amount and account-local date prefilled according to existing defaults, editable within server constraints; inherited category/subcategory, Source and Note; clear explanation that one transaction is created and recurring template is unchanged. Secondary visible outline Link existing transaction opens server-eligible candidates (no auto/fuzzy match) with category, source, actual amount/date, explicit selection and Confirm link. No new transaction is created. Lightweight visible Skip this month action confirms selected month and effect on reserve/pending income; no actual transaction created and recurring plan unchanged. No candidates: explain and offer other valid actions.

Handled details identify generated vs linked vs skipped. An inactive recurring plan is labeled separately from the selected month's handling status. View associated transaction where available. Undo confirms exact effect: generated deletes the generated transaction; linked retains existing transaction; skipped removes occurrence state only. Deleting associated transaction restores unhandled status under existing rules. Respect allowed historical/future operations. Use same authoritative occurrence services, revalidate eligibility at confirmation, and safely reconcile ambiguous outcomes. On confirmed success return to origin, preserve month/filter context and refresh Dashboard, Planned and Transactions as affected. A recorded receipt completes the exact submitted command. Verifying another command preserves the current draft. A closed key clears uncertainty and a new confirmation uses a new key. While submitting or verifying, keep the current screen in place.

### 8.3 Manage plans view

All/Bills/Income and Active/Inactive unified segments default Active. No global Add choice menu. Category-first list with visible template name, subcategory, recurring due/expected day and amount. Dedicated details and full-screen create/edit forms. Complete grouped fields: Bill/Income on create (Bill default; type-specific operations retained), large centered monthly amount, required name, compatible category, optional subcategory, recurring day 1–28, optional Source and Note. Use compact day-of-month picker sheet rather than date calendar, adapting number of columns to effective touch targets; provide clear repeated-month context and minimum touch areas. New plans active by default. Simple Save and return. Edit type remains within its existing bill/income operation. Lifecycle actions (Activate/Deactivate/Delete) below details, with explicit consequences from existing server rules. Do not equate deactivation with skip or imply removal only affects future months unless supported by existing operations.

## 9. Insights — historical analysis

Approved sectioned workspace with unified segmented navigation: Cash flow (default), Spending habits, Changes (full group name Changes over time). Keep all seven existing analyses, with primary metrics and charts visible; only lengthy supporting history expandable. Preserve selections and context across sections. No global selection of an expense category is required for overall analyses; initially show Select an expense category where necessary rather than invent a default. Active and archived expense categories are available for historical analysis.

### 9.1 Periods and controls

Shared 3/6/12 completed months (default 6); compact inline label/segmented period control with adaptive stacking, visible near top of Cash flow and Spending habits; inside Unusual months in Changes because the other cards use independent periods. Show actual covered range/eligible month count, not pretend pre-tracking months contain zero records. Category control only in Category Spending Trends; Drivers independent 1/3/6-month comparison (3 vs previous 3 default with canonical fallback/availability, historical pair selection in 1-month mode); Year-over-year independent latest 12 vs previous 12 completed months. Changing one selection preserves the others. Current incomplete month excluded from completed-period conclusions and visibly distinguished where shown. Respect all account/category start and valid zero-activity rules in the product spec.

### 9.2 Cash flow — Monthly result

Primary typical monthly result (median of eligible completed monthly results), negative break-even gap if applicable, positive/negative/break-even completed-month counts in compact adaptive group. Primary typical result above chart, break-even gap prominent for negative result. Approved two clean lines (income/expense) with no area fill. Completed points use a filled income circle and spending diamond where shown, matching the legend. Draw the smaller circle with a surface-colored ring over the larger diamond where the series meet so both remain visible. Current incomplete month uses dashed connecting segments, hollow versions of the same markers and an explicit incomplete label; the dashed segment shows actual activity to date. Accessible month inspection panel shows exact income, expenses, signed actual result and relevant Transactions drill-down. **E-D01:** default inspection to the current incomplete month when available, with the latest selectable completed month as fallback. For twelve months plus current, reduce axis label density without dropping points. Never infer typical result by subtracting median expenses from median income; server median of results is authoritative.

Leave room for the full selected marker and outline at both Cash flow plot
endpoints. Use the same centers for the plotted points, horizontal labels
and touch inspection. Retain the completed and incomplete marker treatments
and measured horizontal label density at narrow widths.

### 9.3 Spending habits

- **Income and spending consistency:** full-width stacked income and spending panels, each with median income/spending, observed min–max, middle 50% range with statistical range graphic (approved), neutral variation label, and counts of negative-result months coinciding with below-typical income, above-typical spending, both or neither. Use line for min–max, shaded quartile range and median marker. **E-D02:** use independently scaled Income and Spending charts, with explicit scale labels and always-visible exact amounts. Handle equal endpoints/zero values and insufficient history (at least three completed tracked months). Do not imply causation or affordability.
- **Spending composition:** total actual expenses across completed history, horizontal ranked category bars with exact totals/share, all categories with activity including archived, omit zero-activity categories, clear no-expense state. Tap category to select it in Category Spending Trends, bring the card into view and preserve shared period. Avoid confusing a category's share of total with budget usage.
- **Category Spending Trends:** category selector with a single-line closed value at normal text sizes and at most two lines with enlarged text. Keep the archive indicator visible and the full name in the picker and accessible control label. Show the typical completed-month median, current actual category spending and neutral above/below/equal difference. Use vertical monthly bars with a dashed typical reference and a distinct incomplete current month. Month inspection includes category spending, total expenses and actual net, linked filtered Transactions. Expandable reverse-chronological supporting monthly history uses two-line/adaptive rows with month and exact category amount primary, total expenses and signed net secondary, and drill-down to filtered history. Include eligible zero months and current incomplete month. Preserve limited-history indication for fewer than three completed category months. Difference from typical is not money available to spend, a recommendation or a budget.

### 9.4 Changes over time

- **Drivers of change:** independent comparison controls and explicit date ranges; previous/recent average monthly spending, signed total change, diverging horizontal category bars ranked by absolute magnitude, signed changes and secondary contribution percentages. Shared zero-centered scale, neutral increase/decrease hues. Contributions can exceed 100% or be negative; omit unavailable contribution when total change zero but retain changed categories. Include archived and one-sided categories under existing rules.
- **Unusual months:** neutral descriptive findings with month, category/type, actual value and historical median; link to appropriate Transactions filters. Shared period selector in card. At least six eligible completed months and category-specific eligibility; use existing Tukey/materiality rules without new calculations. Distinguish insufficient history from no findings. Not an urgent alert or a judgment.
- **Year-over-year patterns:** fixed previous/recent trailing-year ranges; income, expenses, signed result totals and annual changes; percentage where supported. Stacked comparative metric panels (positive paired bars where appropriate; signed numerical results for negative values); category changes with diverging bars, absolute-change ordering and alphabetical tie-breaker, archived/one-sided categories, Partial history label, unavailable percentage for noncomparable or zero previous amounts. Requires 24 completed tracked months. Retain available summary when category changes are absent.

All analyses use actual transactions, server-authoritative existing statistics and exact money serialization. Keep primary values and charts visible even when supporting history is collapsed. Retain explanatory insufficient-history states for analyses not yet available. No AI, budget, or automated spending advice is added.

## 10. Settings — complete root page

Approved complete scrollable Settings page, not grouped drill-down menu; Categories excluded. Use global header and bottom bar on root. Subtle Account, Preferences and Data Management headings. Cards in reviewed order: account information (Google sign-in, read-only base currency), account time zone, appearance, CSV import, CSV export, sign-out. Read-only information uses compact rows; sign-out is separate restrained destructive row. Account photo/name is in drawer; Settings need not duplicate a prominent profile. Use fictional identity and preferences in design previews.

- **Time zone:** current IANA zone with inline selector opening searchable supported options; selected value is staged, Save time zone appears only when changed, with cancel/reset and pending/success/error handling. No automatic apply or separate settings configuration screen. Explain account-wide financial clock for today, month boundaries, planned status and forecasts. Apply confirmed change across date-sensitive queries, preserving explicit periods when valid. No automatic update when traveling. Currency remains read-only, no FX.
- **Appearance:** System / Light / Dark always visible in integrated icon segmented control (device/sun/moon), immediate application, default System. Device-local preference as in section 3; verify restart persistence and system changes. Preserve original setup/sign-in gate and browser handoff.
- **CSV import:** visible file selection in Settings, then dedicated focused multi-step review with compact step indicator: select CSV; parse/preview and explicit column mapping; resolve classifications; final review/confirm; result screen with imported/skipped/created counts as returned and View transactions (relevant imported month). Use native file picker; preserve existing limits including 10,000 rows, required `localDate`, `type`, `category`, `amount`, optional `subcategory`, `source`, `note`, legacy `tag`/`tags` aliases. Show invalid rows with original row numbers, relevant values and reasons; distinct zero-import result; do not hide validation behind summary counts. Resolve categories/subcategories explicitly; refreshing preview after mapping changes must reflect actual confirmation payload. No write before confirmation; no overwrite or fuzzy historical deduplication; retain current one-confirmation duplicate protection. Clarify recovery for interrupted confirmation. No Excel/bank sync in parity scope.
- **CSV export:** inline enclosed month selector (account-local current default), scope and fields explanation, explicit Export CSV within card, no extra configuration page, native file save/share only after user action. Place the visible spreadsheet warning immediately before Export CSV, associate it with the control for assistive technology, and repeat it in Android’s existing destination dialog. Same lossless format and scoped records as web. Handle cancellation, empty month, failures and temporary-file cleanup; no automatic external upload or sharing. Owner reviews real file save/share behavior in Phase F.
- **Sign out:** explicit confirmation, existing device-session logout/revocation behavior; clear session-scoped financial data, selections and drafts, cancel in-flight reads. Preserve existing unconfirmed revocation feedback and distinguish local sign-out from confirmed server revocation. No account deletion or provider/auth redesign.

## 11. Implementation boundaries and acceptance

### 11.1 Phase A deliverable

Refine the existing Phase A implementation (baseline `d833ea0`), retaining its functioning reusable foundation, shell and isolated fictional flows. Do not restart or implement later-phase real financial functionality. Correct owner-observed header jitter/slow-scroll failure, missing drawer motion/edge gestures, mismatched notch, shared component density, monetary wrapping and chart legibility. The final owner-acceptance gate follows the approved polishing corrections after the second physical review. Audit the existing Expo Router shell, native palette, fonts, safe areas, shared filter/form/feedback components and session boundaries. Keep existing production-capable native paths and real MVP reads/writes operational. Any fixture/preview route must be explicitly isolated from authenticated financial services, not become a production fallback or render simulated financial values as real. Use the established branch and release rules in AGENTS.md. Phase A does not require full financial feature parity. Later phases implement real Transactions/Categories (B), Dashboard (C), Planned (D), Insights (E), Settings/CSV (F), as selected in the active plan. The native design is not authorization to change phase priorities or ship incomplete functionality to the owner release.

Maintain React Native/Expo Router/TypeScript under `mobile/`, existing web stack, versioned `/api/v1` transport, shared server operations, verified bearer and setup gates, user ownership, exact `numeric(14,2)`/Decimal amounts, account-local dates, durable write receipts, and old APK compatibility. No authoritative financial computation on device, no silent currency/date conversion, no automatic ambiguous retries, no speculative data model changes. Cancel/invalidate account-scoped queries appropriately. Preserve existing release, EAS archive inspection, branch exclusion, maintenance and production access safeguards. Do not modify production or the installed owner APK during Phase A design validation.

### 11.2 Representative review matrix

| Area | Evidence required before Phase A acceptance |
|---|---|
| Shell | Drawer/account fallback, six root titles and routes, correct active states, symmetric Add, top hide/reveal on actual scroll, Back, focus return, safe areas, preserved state, no occluded content |
| Dashboard | Final ordering; separate cards; independent balance/month controls; clean charts; positive/negative/unavailable forecasts and attention, including >100% realization and historical empty states |
| Transactions | Date groups, category-first rows, all filters visible, archived filters, long list and recovery, detail/edit/delete and stale/uncertain-state representations |
| Add Transaction | Expense/Income switch with draft preservation, keyboard and initial focus, all visible fields, picker/dirty-close, saving/rejection/uncertain result and successful return to different origins |
| Categories | Drawer route, grouped names, active/archived, atomic edit fixture, removal warning, preserve origin/draft |
| Planned | Monthly / Manage plans, local Add planned item in both views, compact totals, category-first name context, Pending/Handled, actual vs planned, generated/linked/skipped and undo consequences, recurring day selection |
| Insights | All three sections/seven analyses, correct period scope, incomplete distinction, accessible inspection and history expansion, limited history, 12-month and negative-result layouts |
| Settings | Full root page, appearance switching, time zone and account context, simulated import review/result and export selection, sign-out confirmation |
| Cross-cutting | Light/dark rendered evidence on compact and larger phones; large text, screen reader labels/focus order, keyboard, touch reach, contrast, reduced motion; applicable regression checks and independent Mobile UX review |

For actual later-phase integration, compare native and web results on the same isolated fictional account records and exact expected outcomes, including concurrency, ownership, auth, date rollover and compatibility regressions. Use the project reviewers (`reviewer`, `money_integrity`, `data_isolation`, `test_auditor`, `mobile_ux`) according to impact and provide rendered evidence for substantial native changes. Record checks actually run and any outstanding device verification. Signed physical iOS acceptance remains required before iOS release. Owner must review representative flows and approve Phase A before advancing. No release approval is implied by approving this document.

### 11.3 Refinement acceptance evidence

The initial handover marked every representative area Partial; do not carry those forward as verified. Compare the same fictional state and comparable viewport before/after, using the original 37 screenshot review pack and new actual native screenshots. Show full scroll content, all Insights sections, both Planned views, major nested forms/pickers and representative financial states; record device, platform, font scale, theme, scenario and revision. Capture actual motion (slow and rapid scrolling, reversal, edge gestures and cancellation, Back, chart drag vs page scroll) with recordings or reproducible device evidence, not static screenshots alone. Verify no overlapping/split money or labels at normal and large text, correct chart axes/zero and selection, safe-area/keyboard and focus. Recheck all five independent reviewer domains; provide actual evidence to Mobile UX. Report source-only, emulator, simulator and physical evidence distinctly. Retain a repeatable LAN Expo Go review path with existing installed APK untouched. If iOS, TalkBack/VoiceOver or physical testing is unavailable, state the gap rather than claim acceptance. Actual later-phase file/API behavior remains deferred; signed physical iOS before release remains mandatory. Owner review of refined native experience is required before Phase A acceptance.

### 11.4 Final amount inspection verification

The final physical Android review of `b2a56f3` recorded eight satisfactory checks. The owner separately approved the conditional amount inspection in §3.4. Android emulator checks for the correction cover 320 dp and 339 dp at 145% text scale in Light and Dark, both signed maximum USD amounts, an ordinary expense, and French Canadian and Arabic currency formats. The checks include modal dismissal by Close and Android Back, exact clipboard round-trip, and separate inspection and financial-row taps. Mobile lint, typecheck and the targeted regression tests passed.

The owner formally accepted Phase A at `a015d644349548d662abda388a68285bff5923fb` with TalkBack, VoiceOver, iOS rendering, screen-reader focus and announcements, and automated modal and clipboard-failure coverage deferred. The [native SVG dependency advisories](MOBILE_DEPENDENCY_ADVISORIES.md), fresh EAS archive inspection and mandatory signed physical iOS verification before iOS release remain in effect. Phase B is authorized as a functional integration against the accepted designs.

## 12. Reconciliations, open implementation details and owner review

| Topic | Consolidated decision / remaining check |
|---|---|
| Global navigation | Latest owner instruction overrides all earlier bottom-tab/profile-menu alternatives. Settings and Categories are root destinations with persistent bottom bar. |
| Labels | Use Planned (not Planning as root title), Categories (plural). Keep Planning & Forecast as Dashboard card name. Drawer identity replaces profile shortcut. |
| Dashboard order | Monthly Spendings before Planning & Forecast; Needs Attention immediately after Forecast; Planned Items before Recent Transactions. |
| Row hierarchy | Apply category-first consistently to Transactions and Planned, including dashboard previews; keep plan name visible as distinguishing secondary text. |
| Form and filters | Complete visible forms; permanently visible Transactions filters, simple Save button, automatic amount focus. Prior collapsed-filter and amount-in-button proposals are superseded. |
| Planning overview | Compact pending totals only; no progress count/bar as primary card. Handled visible by default; subgroups within type. |
| Insights | Sectioned, two clean cashflow lines, vertical category bars, statistical ranges, visible analysis plus expandable supporting history. |
| Appearance and Settings | Complete root Settings; System/Light/Dark integrated icons; device-local persistence. Keep existing storage unless a demonstrated issue requires change. |
| Account identity | Verify available verified profile fields and permitted minimal additive contract if needed. No speculative auth rewrite. |
| Native geometry and motion | Fitted notch, sliding gesture drawer, stable slow-scroll header and compact calendar context approved; exact geometry, animation curve, thresholds and platform gesture arbitration remain implementation choices validated on devices. |
| Chart/period and state | Verify touch inspection, accessible numerical alternatives, long-period density, historical eligibility, focus and origin preservation. No new financial calculations. |
| Historical planned amounts | Verify authoritative historical availability, current template lifecycle behavior and actual-vs-planned labels; do not invent snapshots or remove inactive history through client filters. |
| CSV and pending writes | Verify current file limits, actual confirmation behavior and native file privacy/recovery in the appropriate milestone; preserve original expense recovery and installed client. |

The owner approved the original specification on 10 December 2026 and all ten refinement areas on 11 December 2026. These approvals establish design direction, not Phase A implementation acceptance or release authorization. The initial implementation is not accepted; the companion `PHASE_A_REFINEMENT_CODEX_TASK.md` defines the correction scope and evidence gate. Earlier concepts are illustrative, not pixel-perfect assets, authoritative fixture amounts or financial truth. Preserve canonical financial behavior even if a concept example used simplified statistics or incomplete data. The owner need not reapprove each individual screen unless a substantive implementation conflict arises; review the actual refined experience together. No Phase B before explicit owner acceptance.
