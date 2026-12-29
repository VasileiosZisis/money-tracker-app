# Phase E Insights implementation plan

**Owner approved.** The owner accepted the E1 shared Insights foundation at
`57e72cf75879904df677a5cefd2dd57adc20ac7f` and authorized E2 Cash flow. The
design decisions are recorded below. The owner accepted the corrected E2
Android development candidate `f615d6d50ca321fcabfc15eb5b52aebd564722fa`
and authorized E3 Spending habits. [Phase D acceptance](MOBILE_PHASE_D_ACCEPTANCE.md) ·
[E1 verification](MOBILE_PHASE_E1_VERIFICATION.md) ·
[E2 acceptance and verification](MOBILE_PHASE_E2_VERIFICATION.md) ·
[E3 verification and owner checklist](MOBILE_PHASE_E3_VERIFICATION.md) ·
[E4 verification and owner checklist](MOBILE_PHASE_E4_VERIFICATION.md)

## Scope and baseline

Bring all seven authenticated web analyses to the existing native Insights
destination. Follow [Mobile Design Specification §9](MOBILE_DESIGN_SPEC.md#9-insights--historical-analysis),
the [product rules](PRODUCT_SPEC.md#insights), and the
[parity plan](MOBILE_FEATURE_PARITY_PLAN.md#e--insights). Keep the existing
Dashboard, Add action, drawer, tabs, authentication, and account settings.
The authenticated native Insights route opens Cash flow. Spending habits and
Unusual months use the same shared period. Changes also contains the independent
Drivers and Year-over-year comparisons. The fictional design preview remains isolated.
The existing web page and its search parameters continue to work. Phase E is
read-only and requires no schema migration, new chart dependency, additional
platform distribution, or changes to forecasting and budgets.

## Seven analyses and native presentation

| Section and card | Data and presentation |
| --- | --- |
| **Cash flow · Monthly result** | Show the server median of completed monthly results, the break-even gap if the median is negative, and positive, negative and break-even counts. Use two clean income and expense lines with no area fill. Show current actuals with a dashed segment, hollow markers and an incomplete label. Inspect any month for exact income, expenses and signed result with a Transactions link. A 13-point series retains every selectable point while reducing axis label density. |
| **Spending habits · Income and spending consistency** | Stack separate income and spending panels. Show median, observed min–max, middle 50%, and the canonical neutral variation classification. Render a range line, quartile band and median marker with exact labels, including coincident endpoints and zero. Show the four negative-result context counts using descriptive language. Fewer than three eligible completed months gives the existing insufficient-history state. |
| **Spending habits · Spending composition** | Show completed-period actual expense total and every category with activity, including archived categories. Use ranked horizontal bars with exact amounts and shares. Omit zero-activity rows and distinguish a no-expense period. Tapping a category selects it in Category Spending Trends and brings that card into view without changing the shared history period. |
| **Spending habits · Category Spending Trends** | With no selection, prompt for an expense category. Include active and archived choices and use contextual Categories if none are available. Show typical spending, current actual category spending and the neutral difference. Use zero-based monthly bars, a dashed reference when typical spending is available, and a distinct incomplete current bar. Provide exact inspection and reverse-chronological, expandable monthly history with two-line/adaptive rows for category spend, total expenses and signed actual net. Keep the primary analysis visible. Link each month to filtered Transactions. |
| **Changes · Drivers of change** | Show explicit previous and recent windows, average monthly expenses and signed change. Rank diverging horizontal category bars by absolute change on a common zero-centered scale. Use neutral orange increases and blue decreases with signed text. Show contribution only when available, including negative shares or shares over 100%. Keep reallocation rows visible when the total change is zero. |
| **Changes · Unusual months** | Group neutral findings by completed month. Show metric or category, direction, actual and historical median. Keep insufficient-history and no-findings states separate. Link to Transactions using the finding’s month, supported type and category. Use the existing Tukey and materiality results. |
| **Changes · Year-over-year patterns** | Show adjacent trailing 12-month ranges, previous and recent income, expenses and signed result, and annual differences. Use paired positive bars within each applicable metric and signed numeric results where appropriate. Render category changes on a separate common diverging scale with absolute-magnitude order and server tie-breaking. Keep archived, one-sided and partial-history rows. Show percentages only where supported and keep summary totals visible if no category changes. |

## Periods, filters and navigation

- Start on **Cash flow**. Use the existing segmented control for **Cash flow**,
  **Spending habits**, and **Changes**. Retain the selected section, independent
  controls, inspected month and each section's scroll position when switching
  sections or returning from Transactions or Categories. When refreshed data
  removes an inspected month, select the latest remaining eligible point.
  Reset account-scoped selections when the account scope changes.
- The shared control offers **3, 6, or 12 completed months**, default **6**.
  Show it near the top of Cash flow and Spending habits and inside Unusual
  months in Changes. It controls Monthly result, consistency, composition,
  category trends and unusual months. Show the actual eligible coverage and
  count separately from the requested period. The current month, when shown,
  is an additional incomplete point outside the completed observation count.
- Put expense-category selection inside Category Spending Trends only. A
  selection does not narrow the other cards. Preserve archives for historical
  filters and reset unavailable selections without changing the shared period.
- Drivers has independent **1, 3, or 6 months**. Respect server availability
  and default to 3 with the canonical fallback to 1. In 1-month mode, show at
  most the server-provided eleven completed consecutive pairs, with the newer
  month selected. Only this mode uses a historical pair. The longer windows
  end at the latest account-local completed month. Retain the last valid
  one-month selection in the workspace while switching comparison lengths.
- Year-over-year has no period selector. It always compares the two adjacent
  trailing years of completed months. Display both explicit ranges and the
  24-month eligibility state.
- Extend the existing scoped Transactions drill used by Dashboard. A Monthly
  result drill selects the inspected month with all types. A category-trend
  drill selects that month, `EXPENSE` and its category. Unusual income selects
  `INCOME`, expense metrics select `EXPENSE`, and a result finding uses all
  types. Only a category-expense finding adds a category ID. Use the existing
  contextual Categories route from the no-categories state. Preserve Insights
  state on return and verify that origin contexts do not leak across accounts.

## Server architecture and read contract

1. Extract the authenticated web page’s input loading and analysis orchestration
   into a server-only Insights reader under `lib/server/`. Keep the formulas in
   `lib/insights/spending-history.ts`, `unusual-months.ts`, and
   `long-term-patterns.ts`. Use the same seven builders, category lookup,
   period handling, and account-local cutoffs from both transports. The web
   server page continues to load directly and owns its URL and presentation
   adapters. The public demo keeps its independent fictional data boundary.
2. Keep a typed reader adapter for the web store and the mobile
   bounded read transaction. Derive and verify identity and completed setup
   in each transport, then evaluate all sections against one request clock and
   one set of inputs. Use a parameterized statement to obtain the three logical
   projections in one database snapshot under the existing mobile read
   isolation: owned expense-category references, earliest actual through today,
   and bounded actual rows with amount, type, local date and category ID. The
   actual projection starts at the first day of the oldest of 24 completed
   months and ends at the server’s account-local current date, inclusive.
   Preserve Decimal precision across the query adapter, including if structured
   fields are serialized by the database. E1 groups the eligible rows when
   the full cent sums fit the builders’ Decimal precision. Above that range
   the reader supplies ungrouped rows to the same builders. Both paths include
   the full period and use existing executor bounds.
3. Keep the API handler thin. Validate through the existing Zod validation
   conventions, authorize with the verified bearer, and use the
   `boundedFinancialGet` pattern. Add DTO validation to the mobile account
   API and expose it through the existing cancellable financial session.
   Use no Prisma types or direct database code in the mobile bundle.

### Mobile API

`GET /api/v1/insights?period=6&categoryId=<owned-expense-id>&changeWindow=3`

| Query key | Parsing and effective behavior |
| --- | --- |
| `period` | Optional enum `3`, `6`, `12`, default `6`. |
| `categoryId` | Optional bounded existing record-ID syntax. Return `selectedCategoryId: null` for a well-formed ID outside the owned expense-category set, using the same response shape as for no selection. |
| `changeWindow` | Optional enum `1`, `3`, `6`, requested default `3`. Return the normalized selection and available windows. No eligible window yields `null`. |
| `changeMonth` | Optional valid `YYYY-MM`. Apply only when the effective window is `1`. A missing or ineligible pair resolves to the latest eligible pair, using the same web rules. |

Use the existing parser for unknown keys, duplicate keys, malformed encoding,
length and request-body limits. Return `400 INVALID_REQUEST` for malformed
query structure and `422 VALIDATION_FAILED` for well-formed queries with
invalid field syntax. Use the existing `401`, `403 SETUP_REQUIRED`, `405`
with `Allow: GET`, and retryable `503` conventions. Preserve existing ingress
failure and rate-limit handling where applicable. Successful payloads use the
existing `200 { data }` envelope, `Cache-Control: private, no-store` and
`X-Request-Id`. Ineligible history is a normal successful response with a
typed empty or unavailable state. There is no write method or endpoint
for fetching raw Insights transactions.

| `data` field | Proposed payload |
| --- | --- |
| `currency`, `localDate`, `currentMonth`, `selection` | Server currency and reference clock; requested shared period; normalized expense category ID, Drivers window and pair month. |
| `history` and `expenseCategories` | Requested completed start/end, eligible completed start/end or `null`, eligible account count, plus scoped reference rows `{ id, name, isArchived }`. Category trends also carries its own eligibility count. |
| `monthlyResult` | Ascending month points with income, expense, signed result and incomplete flag; median, break-even gap, counts and limited-history state. |
| `consistency` | Eligible count, availability, income and expense statistics with min, quartiles, median, max, variation label and available coefficient; negative-result context counts. |
| `composition` | Completed expense total and ordered category rows with ID, name, archive flag, total and share. An empty list distinctly denotes no completed spending. |
| `categoryTrend` | `null` without an owned selection. Otherwise ascending month points with category spending, total expenses, net and incomplete flag; current and typical amounts, signed difference, eligible count and limited-history state. |
| `drivers` | Available windows and pairs, effective selection, previous/recent date ranges, average expenses, signed change, expense-activity state, and ordered categories with previous/recent average, signed change and nullable share of change. |
| `unusualMonths` | Eligible and required counts, availability, and month groups with metric, direction, actual, median and optional category reference and archive state. |
| `yearOverYear` | Eligible and required counts, availability, both date ranges, income/expense/result summaries, signed differences and supported percentages, and ordered category changes with archive and partial-history states. |

Use plain decimal strings for money and percentages at the wire boundary.
Preserve the precision used by the existing analysis, including sub-cent
Driver averages and the sign of sub-cent changes. Treat rounded percentages
from existing builders as already rounded and serialize them without a
second calculation. Counts and fixed window choices are integers and
unavailable measurements are `null`. Validate DTOs at the device boundary.
Chart adapters may convert authoritative amounts to numbers for geometry;
exact display and inspection continue to read the serialized values. Use the
existing mobile money and exact-amount accessibility fallback.

Use one response per committed selection. Changing sections reuses that
response without a fetch. Cache by account-scoped financial query client and
canonical selectors, including account date, currency and time zone. Cancel
superseded reads and gate committed results on the current query so rapid
changes do not show results against the wrong controls. Use the established
foreground refresh, stale interval, pull to refresh and rollover behavior.
Invalidate Insights when actuals or category references change, including
created/edited/deleted transactions, recorded recovery that changed actuals,
generated planned handling and generated undo, and applicable category
metadata changes. A linked or skipped occurrence, recurring-template change,
and balance adjustment do not change Insights values. Drop selections and
financial cache through the existing account-change and setup gates.

## Charts and accessibility

- Reuse `InspectChart`, `chart-geometry.ts`, native `react-native-svg`, the
  existing press/drag and Chart values picker, and the approved spacing and
  semantic palette. Adapt the line and vertical bar displays only as needed
  for authoritative DTOs. Promote or implement shared ranked-share, range,
  diverging, and paired bars from the approved examples after separating
  geometry from fictional data. Keep selection represented by month key when
  data changes so an index shift does not select another month silently.
- Retain zero baselines for bars and a shared zero-centered scale per
  diverging list. Use consistent signed labels even when a value rounds to a
  visually tiny mark. Keep unavailable data out of scale calculations and
  legends. Incomplete points use line/marker treatment plus text. Expose
  variation labels and numerical ranges without relying on color or position.
- Give each chart a non-gesture numerical inspection path and give ranked
  categories readable row names, exact values and accessible selection.
  Preserve vertical scrolling during horizontal chart inspection and
  edge-drawer gestures. Use prescribed target sizes, reduced motion, Light
  and Dark tokens, and large-font row stacking. Reduce decorative axis labels
  before crowding the plot and retain an exact numerical alternative.

## Financial integrity rules

- Use actual transactions through the account-local reference date. Exclude
  future-dated entries, planned amounts, forecasts, balance adjustments and
  other accounts. An actual generated from a plan participates exactly once.
- Preserve the distinct eligibility rules. Account results and consistency
  start at first actual activity. Category trends follow the existing
  account-local category creation boundary. Unusual category history respects
  both starts. Annual category totals start at category creation, with the
  existing partial-history state. Preserve valid zero months and existing
  ordering; pre-tracking months never become synthetic zeros.
- Keep current incomplete actuals out of baselines, counts and completed
  comparisons. Use the existing result median, interpolated consistency
  quartiles and 10%/25% variation thresholds, unusual-month minimum of six,
  strict Tukey fences and 25% materiality including the zero-median rule.
  Category unusual findings still require spending activity in at least three
  eligible months, and annual comparison requires 24 completed tracked months.
- Preserve signed Decimal arithmetic, canonical precision and the existing
  bounded `ownedRecordIdSchema` followed by ownership validation. Drivers derive the exact signed
  change from period expense totals before division. Preserve contribution
  and year-over-year null rules for zero denominators or partial history.
  Chart geometry never changes classification, ranking, totals or eligibility.

## Implementation sequence and verification

| Order | Work and evidence gate |
| --- | --- |
| 1. Characterize web results | Pin fixtures for all seven builders and web query normalization, especially exact money, month boundaries, independent controls and drill filters. Record rendered web baseline and current client compatibility. |
| 2. Share server reads | Extract a server reader with typed web and mobile inputs. Verify web output, URL behavior, category decisions and public demo isolation with existing tests and new coverage where necessary. |
| 3. Add mobile read contract | Add versioned authenticated GET, serializer/parser, contract tests and scoped guarded PostgreSQL cases. Compare all seven DTOs to the web reader at the same clock. Exercise setup, revocation, cross-account IDs, bounded time and old v1 contracts. |
| 4. Build Cash flow | Connect the existing Insights root and session state. Deliver shared period, the monthly line chart, exact inspection and Transactions round-trip. Verify the incomplete boundary and a 13-point large-font layout. |
| 5. Build Spending habits | Deliver both statistical ranges, ranked composition and local category control, chart and history. Verify coverage, archive/empty states, category selection scroll and navigation. |
| 6. Build Changes | Deliver independent Drivers controls and bar scales, Unusual months and the fixed annual comparison. Verify zero net change with category reallocation, insufficient history, historical pairs and partial-history percentages. |
| 7. Validate and hand off | Run web and native suites, lint, typechecks, production-format web build, Android and iOS JS exports, disposable integration and private cross-client render checks. Use all five independent reviewers by impact and provide rendered evidence to Mobile UX. Fix valid findings, re-review substantive fixes, and submit the exact candidate for owner review. |

Add regression tests for the following in the indicated layers.

- **Calculation and parity.** Include empty or only-current accounts,
  tracking older than the 24-month projection, activity and zero gaps,
  category creation-time-zone boundaries, future dates, month/year rollover
  and DST. Pin positive/negative/break-even counts, a true median of results,
  equal quartile endpoints, exact threshold/fence cases, zero medians, new
  categories, archived and one-sided categories, absolute-rank ties,
  sub-cent changes, zero net with reallocation, and annual 23/24-month cutoffs.
- **Transport and data isolation.** Malformed and duplicate fields, unauthorized
  or expired bearer, setup loss, cross-user and wrong-type category IDs,
  response envelope and cache headers, Decimal string precision, no raw row
  leakage, timeout/retry behavior, and previous web and mobile contracts. Use
  two fictional users and assert no data or selectors remain after sign-out
  or account switch. Reuse the guarded fresh fixture procedure.
- **Native interaction.** Selection independence, category scroll-to and Back,
  genuine empty vs error and retry, old response cancellation, rollovers,
  invalidation after eligible actual/category changes, exact drill filters,
  chart selection after data shrink, exact accessibility controls, compact and
  enlarged layouts, overlap, dark/light contrast and touch/scroll conflicts.

## Proposed owner acceptance criteria

1. On the private Samsung candidate with fictional data, open all three
   sections and verify all seven analyses against the authenticated web
   workspace with identical controls and reference dates. Record values and
   explanations for full, thin, and empty histories, archived categories,
   current partial periods, negative results, and trailing-year comparisons with
   partial category history. Keep development verification distinct from
   signed release verification.
2. Exercise 3/6/12 shared periods, category selection from both the selector
   and composition, 1/3/6 Drivers comparisons and historical pairs, and the
   fixed annual range. Verify the controls and chart selections remain in
   context when leaving and returning. Open and Back out of Transactions
   with the expected month, type and category for representative links.
3. Verify readable exact values in Light and Dark at normal and larger text
   sizes on compact and typical widths, including long amount and category
   labels. Test tap/drag and chart values without gestures, incomplete markers,
   focus, horizontal touch vs vertical scroll, load/retry and foreground
   refresh. Record physical TalkBack or any untouched assistive scenarios
   separately. Record device and bundle identity, font scale, screenshots or
   motion evidence, and measured load/switch behavior with a rich fixture.
4. Confirm no existing web Dashboard, Transactions, Planned or installed
   Android contract regression. Keep the signed physical iOS, VoiceOver,
   TalkBack, signed-release performance, advisory and EAS gates from the
   [accepted Phase D record](MOBILE_PHASE_D_ACCEPTANCE.md#platform-and-release-gates).
   Owner milestone acceptance and production release remain separate.

## Owner-approved design decisions

1. **E-D01 · Initial Monthly result inspection.** Open on
   the current incomplete month when present, with the latest selectable
   completed month as fallback. The typical result and completed statistics
   remain the stable headline while inspecting another point.
2. **E-D02 · Consistency range scale.** Use separately scaled Income and Spending
   panels with an explicit scale label and always-visible exact ranges.
   Independently labeled panels keep smaller ranges legible and support
   comparing exact amounts through text.

The approved card order, history choices, formulas and navigation shell are
inputs to this plan. The design decisions govern the later native UI.
