# CashContour — Native Mobile Design Specification

**Status:** Owner-approved design direction · 10 December 2026  
**Suggested repository path:** `docs/MOBILE_DESIGN_SPEC.md`  
**Milestone:** Phase A — Design foundation and navigation, within native feature parity  
**Target:** Shared Android/iOS application; Android-first verification

## 1. Purpose, authority and scope

Define the mobile visual language, navigation, workspace compositions and interaction conventions agreed during owner design reviews. This is the native companion to [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), not a replacement for the existing financial product specification or a claim that the designs have been implemented.

Read this specification together with, and respect the precedence defined by, [AGENTS.md](../AGENTS.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [TECH_DECISIONS.md](TECH_DECISIONS.md), [PRODUCT_SPEC.md](PRODUCT_SPEC.md), [ROADMAP.md](ROADMAP.md) and [MOBILE_FEATURE_PARITY_PLAN.md](MOBILE_FEATURE_PARITY_PLAN.md). Existing financial, ownership, authentication, validation and compatibility rules are authoritative. Raise conflicts rather than silently changing product semantics. This document describes the intended native experience; the installed Android MVP remains the current production baseline.

The owner has selected the major design directions in sections 2–10. Detailed interaction defaults and suggested dimensions consolidate the reviewed proposals; those are accepted as consolidation defaults, subject to native validation and the open implementation decisions in section 12. Section 12 records the remaining implementation decisions. This document does not authorize implementation of all parity phases at once, new API contracts, production release, migrations, infrastructure changes or spend.

### Product intent

CashContour is a calm, manual-first personal finance workspace. The user should be able to understand their position, record a transaction quickly, manage classifications and expected commitments, and investigate their financial history. Prefer clear amounts, compact grouped cards, visible primary controls and explainable financial context to decorative charts, unnecessary steps or hidden primary metrics. Do not present CashContour as a bank, budget/envelope system, or automatic financial advisor.

## 2. Application shell and navigation

### 2.1 Final navigation decision

The latest owner-directed hybrid navigation **supersedes all previous four- and five-destination tab arrangements, offset Add proposals, and the top-right profile button**. Retain the B2.2 Sculpted centre visual treatment for the raised Add action, not the original tab arrangement.

```text
┌─────────────────────────────────────┐
│ ☰  Current workspace title          │  Collapsible top bar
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
- The left-aligned top bar contains the hamburger and the title of the current root workspace. Hide on downward content scroll; reveal on upward scroll without requiring a return to the top. Keep accessible on entry, short/empty/loading content and when focus requires it. Use a sensible motion threshold and reduced-motion behavior to avoid jitter; do not hide the OS status bar or safe-area protection. Workspace controls are not part of the collapsing global bar.
- Drawer opens from the left over the current workspace. Show the authenticated account photo and name, with initials or neutral avatar fallback. Never invent identity or infer ownership from a display name/email. Confirm identity field availability and use minimal verified account data (the current `/api/v1/me` contract is preferences/dates only). Do not expose credentials or expand auth contracts just for a mockup.
- Drawer ordering is Transactions, Categories, Planned, Settings. Highlight the current drawer destination. When a drawer destination is selected, neither Dashboard nor Insights is selected in the bottom bar. Drawer closes on selection, outside tap, explicit close and native Back; contain accessibility focus while open and restore it on close.
- Bottom bar remains visible on all six root workspaces; symmetric Dashboard / raised circular Add / Insights. Use a shallow sculpted notch, neutral card surface, subtle border, restrained elevation, teal primary Add, outline destination icons, visible destination labels and selected accent treatment. Keep the Add accessible name explicit (Add transaction); retain the reviewed visible Add caption unless owner/device review finds a reason to remove it. The notch must not obscure content or touch targets.
- Full-screen transaction creation/editing and nested detail/editor/review flows use contextual Back/Close, not the global drawer/bottom bar. The main Settings page itself is a root workspace and keeps both global navigation areas (supersedes the earlier nested Settings proposal).
- Preserve independent workspace periods, filters, selected sections, and list/scroll positions where practical. Back from nested screens returns to the originating context; Add save returns to the origin and refreshes affected data without forcing a different period or clearing filters. If a changed record does not match the current view, explain rather than silently changing the filter. Back dismisses a keyboard/sheet/drawer before leaving its parent; protect dirty forms and unresolved writes.
- User-facing root name is **Planned**, retaining the previously agreed Planning workspace with Monthly and Recurring views. Categories is a standalone root destination, not a Settings subsection. Contextual links from Transactions, Add Transaction when classifications are unavailable, and relevant Insights states may open the same Categories workspace; preserve draft and origin on return.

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

Use semantic colors for signed actual amounts and meaningful status; pair colors with labels, signs, icons or patterns. Primary actions remain teal for either financial type. Historical changes use neutral analytical colors, not automatic judgments. Support System (default), Light and Dark appearance, applied immediately and proposed as device-local preference, independent of account time zone. Keep system status/navigation bars readable in each theme.

### 3.2 Layout and accessibility targets

Use a 4/8dp spacing rhythm, roughly 12–20dp screen gutters, 16dp standard card padding/radius, 12dp compact inset radius, 10dp controls, 12–16dp gaps between related cards and 20–24dp between major groups. Aim for 36–40 scalable units for hero monetary values, 28–32 for major summaries, 17–20 for secondary money, 14–16 for ordinary text, and readable 12–14 for metadata. These are starting targets, not rigid heights. Prefer at least 48×48dp effective touch targets (including header, calendar, filters and chart alternatives) and a 56dp raised Add circle. Adapt to larger text, long category names and currencies/amounts. Stack two-column panels when they would truncate. Do not shrink text to fit. Account for keyboard, gesture and safe-area insets; reserve bottom content space so the nav/action does not cover the last row. Validate compact (~320–360dp) and larger (~390–430dp) phones, both themes, large text, screen readers and reduced motion.

### 3.3 Shared components and behavior

Reuse a root header/drawer/bottom action shell; card and inset card; financial row and status; month/range selector; segmented filters; searchable classification sheet; form field and amount input; keyboard-aware scrollable form with anchored primary action; detail and confirmation surfaces; chart with accessible numerical inspection; feedback/loading/empty/error components. Use the existing native components and query/session boundaries as a starting point, not parallel feature implementations. Select actual SDK-compatible navigation/chart primitives during implementation; no new dependency is selected here.

- Month selector: previous/next and tappable month/year selection, account-local default, explicit current month reset when useful, range restrictions from the applicable server contract. Do not conflate Dashboard Total Balance, monthly workspace selection and Insights ranges. Preserve state on filter reset.
- Classification selection: alphabetical and searchable, immediate selection/close, explicit None where optional; archived choices in historical filters, excluded in new-entry choices; preserve existing archived assignment when editing under server rules. Parent category changes clear an invalid subcategory, and type changes clear both. Independent historical subcategory filtering remains available with parent context. Do not add predictive matching, recent/frequent category ranking or category icon metadata in this milestone.
- Charts: clean strokes, no area gradients, sparse axes, direct legend/labels, readable text alternative and exact server values. Touch/drag inspection plus accessible month/point selection and persistent numerical detail. Distinguish incomplete periods, no history, zero activity and unavailable values. Do not silently drop valid data points to improve density. For long series, reduce tick labels before sacrificing data. Use numeric conversion for rendering only.
- Feedback: preserve draft on validation/server rejection; inline field errors and focus first invalid field, clear retry action for reads, no false zeroes during loading, neutral empty/no-history states. Busy writes prevent repeat submissions; only show success after authoritative confirmation. Explain uncertain outcomes and expose explicit reconciliation, not automatic retries. Use native accessible announcements; preserve keyboard focus and return focus from dialogs/sheets. Confirm destructive actions with concrete effect, and dirty form discard separately. No fake live financial actions in a design fixture.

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

All are card-based, with separate Monthly Snapshot and Planning & Forecast cards. No separate attention indicator in the global header. Do not replace the expanded balance card with a compact/sparkline hero.

### 4.1 Total Balance

Prominent ending balance, completed-period context, independent range control (All time default), expanded clean line chart of monthly ending balances with no area fill, starting balance and signed net change, and access to manage balance adjustments. Preserve all supported ranges: current year through completed months; trailing 3/6/9/12 completed months; previous 1/2/3 full years; all time; custom inclusive month or full-year ranges. Exclude current/future months and incomplete years. Preserve carry-forward across inactive months and negative balances. Distinguish no completed history from a range without completed months. The headline remains the range ending balance when inspecting another point; show inspected month/value separately. Balance adjustments use dedicated management/add/edit/delete workflows, mutually exclusive; positive amount for strict completed month only. They are ledger-only, not transaction income, forecasts or bank balance. Use the existing product rules for adjustment fields and validation.

### 4.2 Monthly Snapshot

After the independent monthly period control, show Net left now as the primary actual result; actual income and expenses as supporting metrics; projected end-of-month net explicitly labeled as projected. Include cumulative monthly actual income and expense clean lines with accessible point inspection. Current-month data follows the existing cashflow series semantics (do not extrapolate expenses as actuals). Preserve server-defined historical and future-month behavior. Do not blend actual and expected money.

### 4.3 Monthly Spendings

Actual selected-month expenses only. Horizontal category bars, ranked largest first, with exact monetary amounts and share of the total; use the shared chart palette. Bars represent proportions, not budget utilization. Category rows expand into optional subcategory breakdowns (collapsed initially proposed); subcategory percentages clearly identify their parent denominator. Provide relevant month/category/subcategory transaction drill-down. Include archived classifications with activity, and meaningful no-expense states. Do not invent category-specific icons.

### 4.4 Planning & Forecast

All principal metrics visible, no expandable forecast-details section. Neutral outer card, restrained tinted safe-to-spend inset: large Safe to spend, daily and weekly safe-spend values side by side or stacked on narrow screens. Show combined Forecast remaining spend and confidence where applicable, without splitting forecast into reserved-bill/variable rows. Supporting visible panels: spending pace (current daily pace, usual daily pace and above/below/on direction with percentage); planned-income realization (actual received vs total planned, percentage and bounded visual progress indicator). Percentages above 100% must remain numerically visible. Explain unavailable/not-started states, confidence, remaining-day windows and planned income treatment. Show negative safe/daily/weekly amounts as returned; do not clamp them. Pending planned income affects projected net, never safe to spend. Refer to canonical forecast rules rather than duplicating computation.

### 4.5 Needs Attention

After Forecast. Read-only, neutral card with individual semantic icon/text status, calm all-clear state, warning/urgent signals where warranted. Preserve server urgency ordering, selection eligibility and maximum six signals; no automatic matching or correction. Above-usual pace explanation uses actual variable spend versus historical pace through today, excluding active planned-bill categories. Navigation to investigate is allowed where supported, but no implicit mutation.

### 4.6 Planned Items and Recent Transactions

Planned Items first: one card with two stacked groups (bills then income), pending/reserved amounts and active unhandled items only, with date, amount and explicit status. Show category-first with plan name still distinguishable as supporting text, aligning with the later owner choice for Planned. Tap opens the same monthly detail workflow as Planned; View all opens its Monthly view in the selected month. No duplicate inline financial action implementation. Distinguish no active items from all handled.

Recent Transactions next: compact date-grouped category-first rows (align with the final Transactions decision), optional subcategory/source, signed amount, relevant date and details link. View all opens Transactions with the selected month. Do not add a separate dashboard-wide total or substitute pending plans for actual transactions.

## 5. Transactions — approved record-management workspace

No monthly financial summary. Month navigation followed by permanently visible All/Income/Expense type, category and subcategory controls (not the earlier classification filter-sheet-only proposal). Compact scrolling header may be tested, but do not require a separate filter disclosure to reach a filter. Filter reset preserves month; type changes reset classifications, category changes reset dependent subcategory, and independent subcategory filtering works when no category is chosen. Historical archived categories remain selectable, labeled as archived. Maintain account-and-filter-bound cursor paging, explicit Load more, pull-to-refresh, no duplicate rows, and recovery when a cursor becomes invalid. Do not compute totals from incomplete pages.

Date-grouped cards, newest dates first, simple date headings without daily totals; consistent server row ordering within each date. Category-first row: category primary, optional subcategory and source as secondary, optional short note cue, full note in detail, type icon and signed amount with semantic styling. Keep identifiers/labels legible even for long text. Tap opens dedicated read-only transaction details (amount/type, date, classification, source, full note, and linked-plan context where applicable). Edit opens reusable full-screen form; delete has explicit confirmation and explains applicable linked-occurrence effects. Preserve current archived assignments when allowed; handle stale edits, ambiguous writes and invalid relationships safely. On success refresh dependent views, retaining the original month, filters and position when possible. A contextual Manage categories link uses the standalone Categories destination. Pending write review remains prominent and can open the pending month with filters cleared for reconciliation, as the existing MVP does.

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

Type changes clear classification but retain amount/date/source/note. No automatic category selection or forced subcategory prompt. A missing category can route directly to an eligible picker or category management when none exists; preserve other fields when returning. Date defaults to account-local today even if opened from a historical workspace, with explicit calendar picker and absolute date visible alongside relative label. Preserve local-date validation and existing field limits (including Source/Note); do not infer currency from device locale. On keyboard open, ensure the focused field and Done/dismiss action are reachable; tapping a classification selector dismisses keyboard and opens picker directly. Use platform decimal entry and locale-aware normalization, not client float persistence. Fixed Save reachable with keyboard closed, scroll content independent.

Save confirms server result, closes entry, returns to originating workspace and announces brief success. No separate success/Done screen and no automatic Add another workflow. Edit reuses components with original field values, Save changes, explicit discard and stale-update protections. New entry remains Expense default on subsequent opens.

Retain current durable receipt and interrupted-save protection. Confirmed rejection permits correction; uncertain outcome is not a failed transaction. Show pending type, amount, date and classification when available, offer safe same-input retry with original key or history review, and block an unsafe replacement until resolved. Never auto-retry ambiguous writes or discard a pending receipt when closing the form. Account switching/sign-out clears account-scoped visible draft/cache state while preserving required durable server receipt semantics. Existing production expense contract remains supported.

## 7. Categories — independent root workspace

Dedicated Categories destination in drawer (not Settings). Root header, explicit local Add category action and permanently accessible All/Income/Expense plus Active/Archived filters; default all active. Group rows by type, alphabetically within type, with category name primary and subcategory names secondary (owner preference). For long subcategory lists, wrap or show meaningful preview plus remaining count; do not make a count the only row label. Shared financial-type icons, no new custom icon field.

Tap a row for dedicated details/editor. Create and edit complete forms with category name, type (immutable for edit), and optional subcategory rows. Add, rename and stage removals together, then one atomic Save changes; use canonical sentence-case normalization and scoped case-insensitive uniqueness. Show staged removals with restore-before-save affordance; dirty close confirms discard. Archive/Restore are explicit lifecycle operations separate from field saves. Archive preserves historical category relationships, hides category from new entry and keeps historical filtering. No category deletion introduced.

Subcategory removal is different: current schema uses `onDelete: SetNull` for transaction and planned-template subcategory relations. Confirm removal explains existing records remain but lose that subcategory assignment; never claim it preserves the full historical classification. Parent category remains. Preserve current legacy `Tag` / `tagId` mappings. Verify ownership and atomic effects server-side. Do not introduce schema migration to alter these semantics.

## 8. Planned — monthly commitments and recurring templates

Approved: Monthly first, separate Recurring view, grouped by financial type, handled visible by default, compact pending totals (no handling progress bar/count as a headline), category-first rows, internal Pending and Handled sections within each type. Keep plan name visible in supporting text, since two commitments may have the same classification. Local Add planned item creates a recurring plan; global Add creates a transaction.

### 8.1 Monthly view

Monthly/Recurring section control, selected month control, compact pending totals card (bills to pay/reserved and expected income, with optional pending counts), All/Bills/Income filter, Show handled items default on. Show bills first, then income, each with Pending then Handled subsections. Within pending, chronological due/expected day with stable tie ordering; within handled, consistent date ordering. Exact sort tie rules and historical eligibility follow existing server data. Never filter historical handled occurrences merely because a template is currently inactive. Present server-returned statuses (Upcoming, Due today, Overdue, Paid/Received, Skipped, Passed) with icon/text and semantic color. A past Passed item is not automatically paid or skipped. Do not imply future handling is allowed when server rules disallow it.

Category-first rows with subcategory, plan name, due/expected day, status and amount. Pending amount is planned; handled rows show actual linked/generated amount prominently when available, explicitly labeled, with planned amount secondary if different; skipped rows retain labeled planned amount. If an authoritative historical planned amount is unavailable, do not fabricate one: label current recurring amount distinctly and omit unsupported difference. Details can show actual date, origin and comparison from authoritative data. Pending totals remain whole-month financial context, not totals of filtered/paginated rows.

### 8.2 Monthly details and actions

Shared detail screen from Dashboard and Planned; include selected month, classification, plan identity, scheduled date/amount, actual information and status when handled. Unhandled actions: primary Mark as paid/received opens confirmation form with actual amount and account-local date prefilled according to existing defaults, editable within server constraints; inherited category/subcategory, Source and Note; clear explanation that one transaction is created and recurring template is unchanged. Secondary Link existing transaction opens server-eligible candidates (no auto/fuzzy match) with category, source, actual amount/date, explicit selection and Confirm link. No new transaction is created. Skip this month confirms selected month and effect on reserve/pending income; no actual transaction created and recurring plan unchanged. No candidates: explain and offer other valid actions.

Handled details identify generated vs linked vs skipped. View associated transaction where available. Undo confirms exact effect: generated deletes the generated transaction; linked retains existing transaction; skipped removes occurrence state only. Deleting associated transaction restores unhandled status under existing rules. Respect allowed historical/future operations. Use same authoritative occurrence services, revalidate eligibility at confirmation, and safely reconcile ambiguous outcomes. On confirmed success return to origin, preserve month/filter context and refresh Dashboard, Planned and Transactions as affected.

### 8.3 Recurring view

Explicit Add planned item, All/Bills/Income, Active/Inactive default Active. Category-first list with visible template name, subcategory, recurring due/expected day and amount. Dedicated details and full-screen create/edit forms. Complete grouped fields: Bill/Income on create (Bill default; type-specific operations retained), large centered monthly amount, required name, compatible category, optional subcategory, recurring day 1–28, optional Source and Note. Use day-of-month picker rather than date calendar; provide clear repeated-month context and minimum touch areas. New plans active by default. Simple Save and return. Edit type remains within its existing bill/income operation. Lifecycle actions (Activate/Deactivate/Delete) below details, with explicit consequences from existing server rules. Do not equate deactivation with skip or imply removal only affects future months unless supported by existing operations.

## 9. Insights — historical analysis

Approved sectioned workspace: Cash flow (default), Spending habits, Changes (full group name Changes over time). Keep all seven existing analyses, with primary metrics and charts visible; only lengthy supporting history expandable. Preserve selections and context across sections. No global selection of an expense category is required for overall analyses; initially show Select an expense category where necessary rather than invent a default. Active and archived expense categories are available for historical analysis.

### 9.1 Periods and controls

Shared 3/6/12 completed months (default 6); visible near top of Cash flow and Spending habits; inside Unusual months in Changes because the other cards use independent periods. Show actual covered range/eligible month count, not pretend pre-tracking months contain zero records. Category control only in Category Spending Trends; Drivers independent 1/3/6-month comparison (3 vs previous 3 default with canonical fallback/availability, historical pair selection in 1-month mode); Year-over-year independent latest 12 vs previous 12 completed months. Changing one selection preserves the others. Current incomplete month excluded from completed-period conclusions and visibly distinguished where shown. Respect all account/category start and valid zero-activity rules in the product spec.

### 9.2 Cash flow — Monthly result

Primary typical monthly result (median of eligible completed monthly results), negative break-even gap if applicable, positive/negative/break-even completed-month counts. Approved two clean lines (income/expense) with no area fill. Current incomplete month uses dashed connecting segments and distinct hollow markers/explicit incomplete label; dashed segment shows actual activity, not forecast. Accessible month inspection panel shows exact income, expenses, signed actual result and relevant Transactions drill-down; current month default inspection proposed. For twelve months plus current, reduce axis label density without dropping points. Never infer typical result by subtracting median expenses from median income; server median of results is authoritative.

### 9.3 Spending habits

- **Income and spending consistency:** median income/spending, observed min–max, middle 50% range with statistical range graphic (approved), neutral variation label, and counts of negative-result months coinciding with below-typical income, above-typical spending, both or neither. Use line for min–max, shaded quartile range and median marker; numeric values always visible, independent scales explicitly labeled or shared scale where appropriate. Handle equal endpoints/zero values and insufficient history (at least three completed tracked months). Do not imply causation or affordability.
- **Spending composition:** total actual expenses across completed history, horizontal ranked category bars with exact totals/share, all categories with activity including archived, omit zero-activity categories, clear no-expense state. Tap category to select it in Category Spending Trends and preserve shared period. Avoid confusing a category's share of total with budget usage.
- **Category Spending Trends:** category selector; typical completed-month median, current actual category spending and neutral above/below/equal difference; approved vertical monthly bars with dashed typical reference, distinguish incomplete current month. Month inspection includes category spending, total expenses and actual net, linked filtered Transactions. Expandable reverse-chronological supporting monthly history (including eligible zero months and current incomplete month). Preserve limited-history indication for fewer than three completed category months. Difference from typical is not money available to spend, a recommendation or a budget.

### 9.4 Changes over time

- **Drivers of change:** independent comparison controls and explicit date ranges; previous/recent average monthly spending, signed total change, diverging horizontal category bars ranked by absolute magnitude, signed changes and secondary contribution percentages. Shared zero-centered scale, neutral increase/decrease hues. Contributions can exceed 100% or be negative; omit unavailable contribution when total change zero but retain changed categories. Include archived and one-sided categories under existing rules.
- **Unusual months:** neutral descriptive findings with month, category/type, actual value and historical median; link to appropriate Transactions filters. Shared period selector in card. At least six eligible completed months and category-specific eligibility; use existing Tukey/materiality rules without new calculations. Distinguish insufficient history from no findings. Not an urgent alert or a judgment.
- **Year-over-year patterns:** fixed previous/recent trailing-year ranges; income, expenses, signed result totals and annual changes; percentage where supported. Stacked comparative metric panels (positive paired bars where appropriate; signed numerical results for negative values); category changes with diverging bars, absolute-change ordering and alphabetical tie-breaker, archived/one-sided categories, Partial history label, unavailable percentage for noncomparable or zero previous amounts. Requires 24 completed tracked months. Retain available summary when category changes are absent.

All analyses use actual transactions, server-authoritative existing statistics and exact money serialization. Keep primary values and charts visible even when supporting history is collapsed. Retain explanatory insufficient-history states for analyses not yet available. No AI, budget, or automated spending advice is added.

## 10. Settings — complete root page

Approved complete scrollable Settings page, not grouped drill-down menu; Categories excluded. Use global header and bottom bar on root. Cards in reviewed order: account information (Google sign-in, read-only base currency), account time zone, appearance, CSV import, CSV export, sign-out. Account photo/name is in drawer; Settings need not duplicate a prominent profile. Use fictional identity and preferences in design previews.

- **Time zone:** current IANA zone with searchable supported options and explicit Save time zone. Explain account-wide financial clock for today, month boundaries, planned status and forecasts. Apply confirmed change across date-sensitive queries, preserving explicit periods when valid. No automatic update when traveling. Currency remains read-only, no FX.
- **Appearance:** System / Light / Dark always visible, immediate application, default System. Proposed local preference as in section 3; verify restart persistence and system changes. Preserve original setup/sign-in gate and browser handoff.
- **CSV import:** visible file selection in Settings, then dedicated multi-step review: select CSV; parse/preview and explicit column mapping; resolve classifications; final review/confirm; result screen with imported/skipped/created counts as returned and View transactions (relevant imported month). Use native file picker; preserve existing limits including 10,000 rows, required `localDate`, `type`, `category`, `amount`, optional `subcategory`, `source`, `note`, legacy `tag`/`tags` aliases. Show invalid rows and reasons; do not hide validation behind summary counts. Resolve categories/subcategories explicitly; refreshing preview after mapping changes must reflect actual confirmation payload. No write before confirmation; no overwrite or fuzzy historical deduplication; retain current one-confirmation duplicate protection. Clarify recovery for interrupted confirmation. No Excel/bank sync in parity scope.
- **CSV export:** visible month selector (account-local current default), scope and fields explanation, explicit Export CSV, native file save/share only after user action. Same format and scoped records as web. Handle cancellation, empty month, failures and temporary-file cleanup; no automatic external upload or sharing. Owner reviews real file save/share behavior in Phase F.
- **Sign out:** explicit confirmation, existing device-session logout/revocation behavior; clear session-scoped financial data, selections and drafts, cancel in-flight reads. Preserve existing unconfirmed revocation feedback and distinguish local sign-out from confirmed server revocation. No account deletion or provider/auth redesign.

## 11. Implementation boundaries and acceptance

### 11.1 Phase A deliverable

Establish reusable visual foundation, revised shell and representative light/dark native flows using isolated fictional records. Audit the existing Expo Router shell, native palette, fonts, safe areas, shared filter/form/feedback components and session boundaries. Keep existing production-capable native paths and real MVP reads/writes operational. Any fixture/preview route must be explicitly isolated from authenticated financial services, not become a production fallback or render simulated financial values as real. Use the established branch and release rules in AGENTS.md. Phase A does not require full financial feature parity. Later phases implement real Transactions/Categories (B), Dashboard (C), Planned (D), Insights (E), Settings/CSV (F), as selected in the active plan. The native design is not authorization to change phase priorities or ship incomplete functionality to the owner release.

Maintain React Native/Expo Router/TypeScript under `mobile/`, existing web stack, versioned `/api/v1` transport, shared server operations, verified bearer and setup gates, user ownership, exact `numeric(14,2)`/Decimal amounts, account-local dates, durable write receipts, and old APK compatibility. No authoritative financial computation on device, no silent currency/date conversion, no automatic ambiguous retries, no speculative data model changes. Cancel/invalidate account-scoped queries appropriately. Preserve existing release, EAS archive inspection, branch exclusion, maintenance and production access safeguards. Do not modify production or the installed owner APK during Phase A design validation.

### 11.2 Representative review matrix

| Area | Evidence required before Phase A acceptance |
|---|---|
| Shell | Drawer/account fallback, six root titles and routes, correct active states, symmetric Add, top hide/reveal on actual scroll, Back, focus return, safe areas, preserved state, no occluded content |
| Dashboard | Final ordering; separate cards; independent balance/month controls; clean charts; positive/negative/unavailable forecasts and attention, including >100% realization and historical empty states |
| Transactions | Date groups, category-first rows, all filters visible, archived filters, long list and recovery, detail/edit/delete and stale/uncertain-state representations |
| Add Transaction | Expense/Income switch with draft preservation, keyboard and initial focus, all visible fields, picker/dirty-close, saving/rejection/uncertain result and successful return to different origins |
| Categories | Drawer route, grouped names, active/archived, atomic edit fixture, removal warning, preserve origin/draft |
| Planned | Monthly/Recurring, compact totals, category-first name context, Pending/Handled, actual vs planned, generated/linked/skipped and undo consequences, recurring day selection |
| Insights | All three sections/seven analyses, correct period scope, incomplete distinction, accessible inspection and history expansion, limited history, 12-month and negative-result layouts |
| Settings | Full root page, appearance switching, time zone and account context, simulated import review/result and export selection, sign-out confirmation |
| Cross-cutting | Light/dark rendered evidence on compact and larger phones; large text, screen reader labels/focus order, keyboard, touch reach, contrast, reduced motion; applicable regression checks and independent Mobile UX review |

For actual later-phase integration, compare native and web results on the same isolated fictional account records and exact expected outcomes, including concurrency, ownership, auth, date rollover and compatibility regressions. Use the project reviewers (`reviewer`, `money_integrity`, `data_isolation`, `test_auditor`, `mobile_ux`) according to impact and provide rendered evidence for substantial native changes. Record checks actually run and any outstanding device verification. Signed physical iOS acceptance remains required before iOS release. Owner must review representative flows and approve Phase A before advancing. No release approval is implied by approving this document.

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
| Appearance and Settings | Complete root Settings; System/Light/Dark. Device-local persistence proposed; exact native storage choice open. |
| Account identity | Verify available verified profile fields and permitted minimal additive contract if needed. No speculative auth rewrite. |
| Native geometry and motion | Exact header height, scroll threshold/gesture behavior, drawer width, notch shape, safe area and typography require rendered device review; use proposed dimensions as initial targets. |
| Chart/period and state | Verify touch inspection, accessible numerical alternatives, long-period density, historical eligibility, focus and origin preservation. No new financial calculations. |
| Historical planned amounts | Verify authoritative historical availability, current template lifecycle behavior and actual-vs-planned labels; do not invent snapshots or remove inactive history through client filters. |
| CSV and pending writes | Verify current file limits, actual confirmation behavior and native file privacy/recovery in the appropriate milestone; preserve original expense recovery and installed client. |

The owner approved this consolidated specification on 10 December 2026. This approval establishes the design direction, not Phase A implementation acceptance or release authorization. The agreed directions are not yet a tested native implementation. Illustrations in prior discussions are conceptual, use fictional data and sometimes separate scenarios; they are not test fixtures or financial truth. The companion Phase A Codex task references this specification, defines implementation slices and the safe preview mechanism, and requests rendered evidence and independent review. The owner need not reapprove each individual screen unless an implementation constraint or a substantive product conflict arises.
