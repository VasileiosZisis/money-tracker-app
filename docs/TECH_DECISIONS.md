# Tech Decisions (Locked for MVP + Next Phase)

## Purpose

This document locks key technical decisions for the project so the codebase stays consistent.

Use this file to lock:

- architecture choices
- security/scoping rules
- data-shape rules
- validation patterns
- important implementation constraints

This is **not** the product spec.
Agents/engineers should follow this and avoid introducing alternative patterns unless explicitly requested.

---

## Phase model

The project now has two layers:

1. **Original Free MVP baseline**

   - auth
   - setup
   - categories CRUD
   - transactions CRUD
   - dashboard totals
   - transactions list + filters
   - CSV export
   - polish/hardening

2. **Current next phase**
   - CSV / Excel import
   - planned bills
   - planned income
   - basic current-month forecast
- safe-to-spend
- daily safe spend
- weekly safe spend
- spending pace
   - needs-attention dashboard signals

Technical decisions in this file apply across both layers unless explicitly stated otherwise.

---

## Stack

Locked stack:

- Next.js App Router + React + TypeScript
- PostgreSQL
- Prisma ORM
- NextAuth with Prisma adapter
- Tailwind CSS
- The Next.js web app and shared backend stay at the repository root. The
  native client uses React Native, Expo Router, and TypeScript under
  `mobile/`, with isolated dependencies and tooling. Use SDK-compatible
  dependencies and EAS for signed device builds. Preserve the root web build and
  Vercel deployment. [Active native plan](MOBILE_FEATURE_PARITY_PLAN.md)

Do not replace the stack unless explicitly requested.

---

## Authentication

Locked decisions:

- The current web app uses Google OAuth through NextAuth with JWT cookie sessions.
- NextAuth route handler at:
  - `app/api/auth/[...nextauth]/route.ts`
- Sign-in page:
  - `/login`
- Session must include `session.user.id`
  - use NextAuth callbacks to attach `user.id` to session
  - add TypeScript module augmentation in `types/next-auth.d.ts`
- Session resolution is memoized with React `cache()` for the lifetime of each
  server request so layouts, pages, and nested data loaders share one result.
  It must not use persistent or cross-request caching.

The first mobile milestone uses Google and establishes independently revocable
native sessions. Resolve a verified provider identity through the existing
account relation to the stable internal `User.id`. Web cookie auth and mobile
auth supply the same internal identity to shared server operations. Future
verified methods require explicit, authenticated account linking. A matching
email alone is insufficient to link or merge accounts. Password-based
authentication is outside the product direction. See the
[authentication roadmap](ROADMAP.md#authentication-roadmap).

Android is the primary native development and verification platform after
the signed Android proof and production MVP acceptance. Keep platform-specific
sign-in, OAuth configuration, and callbacks at the client boundary. The
shared mobile exchange verifies a fresh server-issued nonce in the ID token.
Shared server operations enforce the same account ownership, data isolation,
and financial integrity requirements across transports.

Mobile sessions have an additive persistence and credential design with
per-session refresh history and single-use challenges. See the
[mobile session foundation](MOBILE_SESSION_FOUNDATION.md) for lifecycle rules
and implementation evidence.

`GET /api/v1/me` uses only the authenticated mobile bearer identity. It
shares the web setup-state decision, returns only account preferences and
account-local dates, and works before setup is complete. Native account
queries are scoped to one session lifecycle. Refresh credentials stay in
device-only SecureStore, with a separate non-secret local sign-out marker.
Browser setup uses its own authenticated web session.

Financial reads enforce completed setup after validating the bearer session.
Native Dashboard and Transactions reuse server-only web read operations.
Totals cross the API boundary as Decimal strings. Transaction continuations
carry the account-local month and use an account-and-filter-bound cursor.
Financial query caches are in memory for one session and are cleared at
sign-out or when the account loses completed setup.

Native writes use the bounded mobile PostgreSQL executor. Shared server
validation determines values and classification eligibility for both clients.
Transaction creation and explicit interrupted-save reconciliation serialize on
the same account-and-key receipt scope. A committed receipt survives edits and
deletions, and an explicitly closed key rejects late submissions. See the
[mobile transaction contract](MOBILE_AUTH_API.md#transaction-creation-and-reconciliation).

Phase B shares parameterized transaction and classification mutations between
the web actions and versioned native handlers. An account-scoped advisory lock
coordinates web and native edits, import, starter classification creation and
planned occurrence writes. Record revisions are compared under that lock.
Timestamp values in shared SQL reach revision hashing as canonical UTC text
so the web and native database drivers produce the same revision. Transaction
deletion uses a separate revision that includes any associated planned
occurrences. Updates, deletion and classification writes reuse the existing
bounded executor and durable receipt table. [Phase B API contracts](MOBILE_AUTH_API.md#phase-b-transaction-and-classification-records)

Phase D extends the financial lock to the recurring-template lifecycle and
shares planning operations across the web and native transports. Monthly
reads use one PostgreSQL statement for the page and whole-month totals.
Occurrence revisions include the template and relevant actual transaction
state. Lifecycle confirmations include the existing occurrence history.
Candidates use a signed keyset scoped to the account, plan, month and planning
revision. The underlying bill, income and occurrence tables and existing
receipt retention rules are unchanged. [Phase D API contract](MOBILE_AUTH_API.md#phase-d-planned)

Nitro Google Sign-In is verified on the signed Android development variant
and provisional on iOS. Preserve the iOS client implementation and
configuration. Physical signed iOS verification is deferred and required
before an iOS release. Resolve applicable public App Store login requirements
as a separate release decision. [Completed MVP](MOBILE_IMPLEMENTATION_PLAN.md) ·
[Active native plan](MOBILE_FEATURE_PARITY_PLAN.md)

---

## Route protection + setup enforcement

### Local setup preview

`/dev/setup` is outside the authenticated and onboarding route groups. Its server
page returns the native not-found boundary unless `NODE_ENV` is `development` and
`VERCEL` is unset. The authenticated layout uses the same predicate to enable the
Development sidebar group. It is unavailable in production and deployed previews.

Shared `components/setup/` presentation accepts fields/form slots without importing
session helpers, database access or account actions. Real onboarding wrappers retain
their existing lookups, server actions and redirects. The local preview uses fictional
values and the setup validators in a browser-only reducer, with no persistence or
network mutation. Submission is disabled in server HTML until hydration. Metadata
is noindex; direct local access does not require authentication.

The shared setup frame uses a fixed navy/mint palette and Inter through scoped
CSS variables, without reading or changing saved app theme preferences. Real
onboarding retains a server-rendered form with its existing actions and redirects;
the preview retains its client-only submit handler. `TimeZoneSelect` accepts an
optional `appearance="setup"` for presentation and period-free guidance, defaulting
to its existing Settings appearance. Time-zone suggestion, selection, validators,
account identity and persistence behavior are unchanged.

Two layers are required.

### 1. Auth protection

Use:

- `proxy.ts` with `next-auth/middleware`

Protected authenticated routes include:

- `/dashboard`
- `/transactions`
- `/insights`
- `/categories`
- `/setup`
- `/planned`
- `/planned-income`
- `/settings`

`/planned` is the canonical planned-items workspace. `/planned-income` remains
protected only as a compatibility redirect to `/planned?type=INCOME`, translating
legacy income edit parameters when present.

`/settings` is the single user-facing workspace for account time zone, CSV
import, CSV export, and theme. CSV import keeps its authenticated `/api/import/*`
handlers, and authenticated CSV downloads use `/settings/export/download`.

### 2. Setup enforcement

Use the app layout server-side for setup gating.

In `app/(app)/layout.tsx`:

- query the authenticated user record
- if `hasCompletedSetup` is false or `timeZone` is null, redirect to `/setup`
- if user visits `/setup` with completed setup and a configured time zone, redirect to `/dashboard`

Both CSV import route handlers load the authenticated user's account preferences
and require completed setup and a confirmed time zone before reading the request
body or calling import logic. They return JSON with HTTP 401 for unauthenticated
requests and HTTP 403 when setup is incomplete.

Do not move setup enforcement fully to the client.

---

## Database + money types

### Synthetic public demo boundary

`/demo` is outside the authenticated layout and protected-route matcher. Its
dedicated public server actions validate and transform fictional snapshots only;
they must never import database access, session resolution, or authenticated
application actions. Authenticated routes and their ownership checks are unchanged.

Demo snapshots have a version, serialized transactions, and monthly occurrences.
Per-tab `sessionStorage` holds the latest accepted snapshot. Canonical categories,
templates, currency (EUR), time zone (UTC), September 15, 2026 reference instant,
and opening adjustment are server-controlled fixtures. Browser state and URL
parameters are untrusted: validate snapshots and commands with Zod, normalize
view parameters, bound transactions to 500 and occurrences to 125, and verify
IDs, category/type/subcategory relationships, and occurrence/transaction links.
Actual transaction/receipt/payment dates stop at the fixed example date so all
demo actual-total and current-month analysis windows remain consistent.

Reuse the existing server-side Decimal forecast, balance, attention, and Insights
helpers. Monetary values cross the client boundary as strings; chart-only numbers
are derived on the server. There are no demo database writes, guest users, shared
visitor state, migrations, or cleanup jobs. Do not introduce anonymous identity
fallbacks into real-account authentication or data access.

App and demo share presentation through explicit display models and slots, not
through an authentication bypass or guest account. `components/app-shell/`
contains the shared shell/sidebar/contextual presentation; authenticated wrappers
supply account navigation and identity, while the demo supplies four synthetic
view destinations and a fixed-calendar context. Real account midnight refresh
remains active; fixed demo calendars do not read the current date or create timers.

`lib/presentation/` prepares money labels, signs, metric badges, and comparison
bars on the server. Insights views receive serialized labels and explicit
transaction destinations; their server wrappers retain Decimal preparation.
Shared views never import database/session access or authenticated actions.
Only display chart geometry uses numeric conversion; serialized snapshots and
server transition commands remain unchanged at version 1.

Demo restore, navigation, and mutations retain the last accepted state on request
failure. Requests use a generation guard so Reset and newer navigation invalidate
older responses. A temporarily failed restore preserves stored edits for retry;
invalid snapshots restore the sample. Missing/failed browser storage uses memory
and displays its reload limit.

Locked decisions:

- money stored in Postgres as `numeric(14,2)`
- Prisma uses `Decimal`
- never use float for money
- `Transaction.amount` is always positive
- transaction sign is implied by `Transaction.type`:
  - `INCOME`
  - `EXPENSE`

Currency rules:

- per-user base currency stored on `User.currency`
- store ISO 4217 code string, for example:
  - `EUR`
  - `GBP`
  - `USD`
- no FX conversion
- no multi-currency transaction support in this phase

---

## Dates and month boundaries

Locked date strategy:

- store one nullable IANA identifier on `User.timeZone`; it is nullable because
  NextAuth creates the user before setup
- require a confirmed time zone before authenticated app routes can render
- derive today, the current month, forecast reference dates, transaction
  defaults, and export/import fallbacks from the account time zone
- never derive an account calendar date from the Vercel/server runtime time zone
- store transaction date as a local date string:
  - `Transaction.localDate = "YYYY-MM-DD"`
- month queries use local-date string ranges
- avoid DateTime month-boundary logic for transactions to prevent timezone / DST bugs

Recommended month query pattern:

- `localDate >= "${YYYY}-${MM}-01"`
- `localDate < first day of next month`

This same local-date approach should drive:

- dashboard month filters
- export ranges
- import validation
- forecast month boundaries

---

## Data model decisions

### Users

Keep:

- `hasCompletedSetup: boolean`
- `currency: string`
- `timeZone: string?`

Users confirm the time zone during setup and can change it from `/settings`.
Existing completed users with a null time zone complete a one-time time-zone
step; migrations do not guess or backfill the value.

### Categories

Keep:

- `isArchived: boolean`

Rules:

- archiving is allowed even if category already has transactions
- archived categories are hidden in new-transaction dropdowns by default
- existing transactions keep their category relationship
- category ownership must always be verified by `userId`

### Transactions

Transaction fields remain:

- `type`
- `amount`
- `localDate`
- `categoryId`
- optional `subcategoryId`
- `source`
- `note`

Rules:

- amount is positive
- type determines income vs expense
- optional subcategory must belong to the selected category
- imported transactions become normal transactions after confirmation
- imported transactions use the same validation rules as manual transactions

### Subcategories

Add a separate model:

- `Subcategory`

Compatibility mapping:

- Prisma exposes `Subcategory` and `subcategoryId`
- PostgreSQL retains the existing `"Tag"` table and `"tagId"` columns through `@@map` and `@map`
- this terminology change must not drop, recreate, or backfill existing classification data

Rules:

- subcategories belong to exactly one category
- subcategory names are unique within a category
- subcategories can classify transactions, planned bills, and planned income
- subcategories are optional
- when a category changes, an old subcategory is not preserved unless the submitted subcategory belongs to the new category
- deleting a subcategory sets related transaction/planned item `subcategoryId` to `null`

### Planned bills

Add a separate model:

- `PlannedBill`

Minimum fields:

- `id`
- `userId`
- `name`
- optional `source`
- optional `note`
- `amount`
- `dueDayOfMonth`
- `categoryId`
- optional `subcategoryId`
- `isActive`
- timestamps

Rules:

- planned bills are separate from transactions
- planned bills are expense-only
- planned bills must use a category owned by the same user
- planned bill category must be `EXPENSE`
- optional planned-bill subcategory must belong to the selected expense category
- `dueDayOfMonth` must be `1–28`
- planned bills do not automatically create transactions in this phase
- monthly paid/skipped state belongs in `PlannedBillOccurrence`, not on the reusable planned bill template
- forecasts must use explicit occurrence state rather than fuzzy matching to decide whether a planned bill is still unpaid for a month
- paid planned-bill occurrences must record whether the linked transaction was generated by the planned-bill action or linked from an existing transaction
- undoing a generated planned-bill payment deletes the generated transaction; undoing a linked existing transaction removes only the occurrence and keeps the transaction
- generated planned-bill payment transactions inherit the planned bill category,
  optional subcategory, optional source, and optional note; the planned bill
  name remains template identity only

Do not merge planned bills into the transaction table.

### Planned income

Add a separate reusable model:

- `PlannedIncome`

Minimum fields:

- `id`
- `userId`
- `name`
- optional `source`
- optional `note`
- `amount`
- `expectedDayOfMonth`
- `categoryId`
- optional `subcategoryId`
- `isActive`
- timestamps

Rules:

- planned income is separate from transactions
- planned income is income-only
- planned income must use a category owned by the same user
- planned income category must be `INCOME`
- optional planned-income subcategory must belong to the selected income category
- `expectedDayOfMonth` must be `1-28`
- planned income does not automatically create transactions
- monthly received/skipped state belongs in `PlannedIncomeOccurrence`, not on the reusable planned income template
- pending planned income affects projected month-end net
- pending planned income does not affect conservative safe-to-spend
- pending planned income can create dashboard attention signals when it is due, overdue, or important context for negative safe-to-spend
- paid/received planned-income occurrences must record whether the linked transaction was generated by the planned-income action or linked from an existing transaction
- undoing a generated planned-income receipt deletes the generated transaction; undoing a linked existing transaction removes only the occurrence and keeps the transaction
- planned-income transaction link hints are deterministic labels only; they must not auto-match or auto-link transactions
- generated planned-income transactions inherit the planned income category,
  optional subcategory, optional source, and optional note; the planned income
  name remains template identity only

Do not merge planned income into the transaction table.

### Balance adjustments

Use a separate user-owned `BalanceAdjustment` model for money that belongs in
historical balance without becoming transaction income.

Locked fields and storage:

- `userId` derived from the authenticated session
- positive `amount` stored as Prisma `Decimal` / Postgres `numeric(14,2)`
- `effectiveMonth` stored as a strict `YYYY-MM` completed-month string
- optional note and timestamps
- cascading deletion with the owning user
- index on `(userId, effectiveMonth)`

Rules:

- adjustments can be created, edited, and deleted
- create and update reject zero, negative, current-month, and future-month data
- every read and mutation is scoped to the authenticated `userId`
- adjustments affect Total Balance only
- adjustments never affect transaction income, expenses, planned items,
  safe-to-spend, or forecast calculations
- negative/debit adjustments and separate accounts are not part of V1

---

## Total Balance decisions

Total Balance is a calculated completed-month ledger view, not a bank balance or
reconciliation system.

Locked formulas:

- `endingBalance = balanceAdjustmentsToDate + incomeToDate - expensesToDate`
- `netChange = incomeInPeriod - expensesInPeriod + balanceAdjustmentsInPeriod`
- `endingBalance = startingBalance + netChange`

Period rules:

- current and future months are excluded
- custom month ranges are inclusive complete months
- custom year ranges expand to complete January-December years
- activity before the selected period remains in starting balance
- months without activity carry the previous ending balance forward
- negative balances remain visible

Dashboard rules:

- Total Balance renders before Monthly Snapshot
- Total Balance period parameters are independent from the Monthly Snapshot
  `month` parameter and are preserved across dashboard mutations
- Total Balance defaults to all time
- invalid balance ranges normalize to all time and return an actionable error
- Add Money, adjustment management, and adjustment editing share one local
  client state and are mutually exclusive. Their `balanceAdjustment` query
  state is synchronized with the native history API without a server
  navigation, while direct links and validation-error redirects remain
  supported.
- calculations stay Decimal-safe on the server; chart numbers are display-only

Phase C web and native Dashboard use the same server-only monthly and
historical read statements and domain helpers. Monthly totals, series,
classifications, forecast inputs and planned states are gathered in a single
statement snapshot. Total Balance uses an independent completed-month snapshot
grouped in PostgreSQL at exact precision. Native rechecks its bearer and setup
under the bounded mobile executor and uses the locked account settings and
database clock. Web retains its authenticated boundary and link candidates.
Exact inspection and label values use decimal strings. The native adjustment
operations use the shared finance lock and revisions also used by the web editor,
with native-only durable receipts. The existing adjustment table and receipt
storage suffice.

---

## Forecast decisions

Forecast is intentionally lightweight in this phase.

Locked decisions:

- forecast is computed on demand
- forecast results are **not persisted**
- forecast is derived from:
  - actual transactions
  - active planned bills
  - active planned income
  - month/date helpers
  - forecast helper utilities

Required derived metrics:

- `netLeftNow`
- `forecastRemainingSpend`
- `projectedEndOfMonthNet`
- `safeToSpend`
- `dailySafeSpend`
- `weeklySafeSpend`
- `spendingPace`
- `plannedIncomeRealization`
- `pendingPlannedIncome`

Locked formulas:

- `netLeftNow = incomeSoFar - expenseSoFar`
- `forecastRemainingSpend = unpaidPlannedBills + variableCategoryForecast`
- `projectedEndOfMonthNet = netLeftNow + pendingPlannedIncome - forecastRemainingSpend`
- `safeToSpend = netLeftNow - forecastRemainingSpend`
- `dailySafeSpend = safeToSpend / remainingDaysIncludingToday`
- `weeklySafeSpendDays = min(7, remainingDaysIncludingToday)`
- `weeklySafeSpend = safeToSpend / remainingDaysIncludingToday * weeklySafeSpendDays`
- `currentDailyPace = selectedMonthVariableExpensesSoFar / elapsedDays`
- `historicalDailyPace = trailingUsableMonthVariableExpenses / trailingUsableMonthCalendarDays`
- `historicalExpenseToDate = historicalDailyPace * elapsedDays`
- `spendingPacePercentage = (currentDailyPace - historicalDailyPace) / historicalDailyPace * 100`
- `plannedIncomeRealization = actualReceivedPlannedIncome / totalActivePlannedIncome * 100`

Forecast rules:

- forecast targets the selected month, with current month as the priority
- forecast must stay deterministic and explainable
- use up to six trailing full usable months for variable spend where possible
- a usable history month contains at least one eligible variable expense
- confidence is deterministic: Low for 0-2 usable months, Medium for 3-5, and
  High for 6 or more
- current-month run rate and no-data fallbacks have Low confidence
- weekly safe spend preserves negative values and returns zero for completed months
- spending pace uses actual variable expenses only and excludes every active
  planned-bill category from both current and historical inputs
- spending pace uses elapsed days for the current month, the full selected-month
  calendar for a completed past month, and up to six usable trailing full months
  for its historical baseline
- spending pace is unavailable for future months and when no usable historical
  baseline exists; direction is based on the percentage rounded to one decimal
- the Spending pace metric stays compact; only an above-usual current-month pace
  creates a warning attention signal, ordered after due-soon planned bills
- that signal compares the exact `variableExpenseSoFar` transaction sum with
  `historicalExpenseToDate`, using the existing historical daily pace rounded to
  four decimal places and account-local elapsed days including today. The
  comparison stays Decimal until currency formatting; never reconstruct the
  actual sum from the rounded current daily pace. Without a positive baseline
  or for a future month, the historical comparison is null
- the signal shows the day, actual and approximate historical comparison
  amounts, existing percentage difference, usable historical-month count, and
  active planned-bill category exclusion. It describes recorded pace, not a
  budget, spending limit, or new forecast; warning eligibility, priority, and
  the six-item attention limit remain unchanged
- planned-income realization uses the linked/generated transaction amount for
  received occurrences and includes pending and skipped active templates in its
  denominator; results may exceed 100% and are rounded to one decimal
- realization is available for current and completed past months, uses a
  Not-started state for future months, and is unavailable without active plans

Do not introduce:

- ML/AI forecasting
- background jobs
- persisted forecast snapshots
- hidden “smart” adjustments the user cannot understand

---

## Import decisions

Import is a manual, user-triggered flow.

Locked decisions:

- CSV support is required
- `.xlsx` support is optional if straightforward to add cleanly
- import must provide preview before DB write
- import must validate row-by-row
- import must never overwrite existing transactions
- import creates new transaction rows only

Minimum supported import fields:

- `localDate`
- `type`
- `category`
- `amount`

Optional fields:

- `source`
- `note`
- `subcategory`

Legacy CSV headers `tag` and `tags` remain accepted as aliases for `subcategory`.

Validation rules:

- date must be valid `YYYY-MM-DD`
- amount must parse to positive decimal
- type must map to supported values
- category must be mapped before confirm
- optional subcategory must resolve inside the selected category before confirm

Category handling rules:

- during import, unknown categories may be:
  - mapped to an existing category, or
  - created as new categories
- category creation must still be scoped to the authenticated user

Duplicate handling rules:

- During confirmation, count matching records in the same account created
  from the preview timestamp onward on the submitted ledger dates. Each
  matching record can suppress one submitted row.
- Compare the type, local date, two-decimal amount, resolved category and
  subcategory IDs, Source and Note as separate fields. Treat absent optional
  values as empty for this comparison. Literal pipes are part of their field.
- Native confirmation and reconciliation bind to a durable operation key.
  Keep this request binding separate from duplicate comparison.
- do not implement fuzzy historical dedupe in this phase

Import persistence rule:

- do not build a complex import-history system in this phase
- preview state can be temporary / lightweight
- simplest safe implementation is preferred

---

## Mutations and validation

Locked implementation pattern:

- use server actions in `/actions/*` as the default for app mutations
- route handlers in `app/api/*/route.ts` are allowed for interactive client-side workflows that need a server boundary, such as import preview/confirm
- the approved mobile boundary is versioned JSON at `/api/v1/` using Next.js
  Route Handlers. Extract shared server-only operations where needed and retain
  the existing web action interfaces and financial behavior. Mobile writes use
  server-side validation, ownership checks, and durable retry protection. Money
  crosses the JSON boundary as decimal strings. Database access and financial
  calculations stay on the backend.
- validate all inputs on the server using Zod schemas in `/lib/validators/*`
- all DB access must be server-side
- no direct client DB access

This applies to:

- setup
- categories
- subcategories
- transactions
- planned bills
- planned income
- balance adjustments
- import validation and confirmation

---

## Query scoping (security rule)

This is mandatory.

- every application query of user-owned data MUST be scoped by the trusted
  internal user ID from the web session or a verified mobile session
- never trust client-provided `userId`
- if an entity is accessed by ID:
  - verify it belongs to the authenticated user before read/update/delete

This rule applies to:

- categories
- subcategories
- transactions
- planned bills
- planned income
- balance adjustments
- imports
- dashboard data
- export data
- forecast inputs

---

## UI / forms

Locked UI/form approach:

- minimal UI
- responsive
- no unnecessary wizard complexity outside setup/import
- validation messages must be visible and actionable

Transaction form fields remain:

- `type`
- `amount`
- `localDate`
- `categoryId`
- optional `subcategoryId`
- `source`
- `note`

Transaction-page interaction rules:

- month, type, category, and subcategory filters use URL search parameters and
  GET navigation so filtered views remain addressable
- the month control preserves applied advanced filters, while advanced-filter
  Reset preserves the selected month
- a small client component may own advanced-filter disclosure and cascading
  draft selections; transaction reads and effective filter normalization remain
  server-side
- a client edit-form wrapper may compare current serialized field values with
  the original transaction to disable Save changes until the form is dirty
- update and delete operations remain server actions with the existing
  server-side validation and ownership checks; client dirty-state detection is
  a UX affordance, not a validation or authorization boundary

Insights-page interaction rules:

- read Insights data directly in the web server page through the shared
  server-only Insights reader. Mobile uses the authenticated, bounded
  `/api/v1/insights` GET with the same reader and statistical builders
- key native Insights reads by session cache, requested period, expense
  category selection, independent Drivers window and applicable month pair, and account
  local date, current month, currency and time zone. Consume the scope's abort
  signal and validate the period and returned account clock before publishing
  data. If a read crosses midnight, recheck the account clock and load the
  new key. Keep numerical chart coordinates separate from exact labels
- keep native cards visible while their own selectors and account clock
  match. Only publish values with a matching response and show server-normalized
  controls without a follow-up request. Derive money labels from serialized
  decimals and retain sub-cent Drivers amounts through exact inspection
- keep planning cache invalidation for Insights tied to generated actuals
  and their undo, including recorded recovery. Persist the actuals impact
  derived from revision-pinned undo details with the existing device-only
  receipt marker. Recovered undo markers from earlier clients still refresh
  conservatively when the effect is unknown
- use URL-backed `categoryId`, `period=3|6|12`, `changeWindow=1|3|6`, and
  `changeMonth=YYYY-MM` controls, with 6 completed months as the default shared
  Insights period and 3 months as the default Drivers window; `categoryId` is
  optional so account-wide analysis remains visible in the default state
- normalize `changeWindow` to an eligible equal-length comparison, falling
  back from the default 3 months to 1 month when necessary; the recent window
  always ends at the latest completed account-local month and the preceding
  window is immediately adjacent
- apply `changeMonth` only to month-to-month mode, treating it as the newer
  completed month and deriving its immediately preceding month; normalize
  missing or invalid values to the latest eligible pair and expose at most the
  latest eleven pairs from the bounded transaction result
- keep Drivers independent of the shared Insights period and query one bounded
  range containing the latest 24 completed months plus the current month; each
  Insights calculation applies its own completed-period boundaries to that
  shared transaction result, while Drivers continues using only its latest
  twelve completed months
- query actual transactions only, always scoped to the authenticated user, and
  aggregate monetary values and period averages with Prisma `Decimal`
- preserve the Decimal precision of average values and changes through the
  server-rendered presentation contract so sub-cent averages retain their true
  sign; round only their formatted currency display
- calculate overall and category average monthly changes by subtracting period
  expense totals before dividing by the comparison length; do not subtract
  separately rounded monthly averages
- compute income and spending consistency from eligible completed months in
  the shared Insights period, using Decimal medians and linearly interpolated
  quartiles; classify the coefficient `(Q3 - Q1) / (Q3 + Q1)` as Low at 10%
  or less, Moderate above 10% through 25%, and High above 25%
- keep consistency unavailable below three completed months, distinguish
  intermittent activity from an all-zero history, and classify negative-result
  context against the income and expense medians without claiming causation
- detect unusual completed months only when the shared period contains at least
  six eligible months; use linearly interpolated quartiles and strict Tukey
  fences at `Q1 - 1.5 x IQR` and `Q3 + 1.5 x IQR`, plus an absolute difference
  from the median of at least 25% to suppress immaterial flat-series deviations
- when an unusual-month median is zero, treat any non-zero fence-crossing
  difference as material; category-level detection also requires at least three
  months with expense activity and retains valid zero months after category
  tracking begins at the category's account-local creation month
- keep unusual-month calculation in the shared server reader and link each
  web finding to the existing Transactions `month`, `type`, and `categoryId`
  filters without adding a separate query or client fetch for findings
- compare long-term patterns as two adjacent trailing 12-completed-month windows
  ending with the latest completed account-local month; require all 24 months
  to be on or after first account activity and keep the current month excluded
- aggregate annual income, expenses, results, signed changes, and category
  spending with Decimal arithmetic; percentage changes are unavailable for
  result, zero previous totals, and categories with partial history
- include every category with a non-zero tracked annual change and begin its
  totals at the category's account-local creation month; retain newer categories
  with a neutral partial-history label rather than extending their baseline
  backward
- keep the Recharts component as the only required client boundary and pass it
  plain serialized display data
- link monthly rows to the existing Transactions filter contract using `month`,
  `type=EXPENSE`, and `categoryId`

Planned bill form fields:

- `name`
- optional `source`
- optional `note`
- `amount`
- `categoryId`
- optional `subcategoryId`
- `dueDayOfMonth`
- `isActive`

Planned income form fields:

- `name`
- optional `source`
- optional `note`
- `amount`
- `categoryId`
- optional `subcategoryId`
- `expectedDayOfMonth`
- `isActive`

Planned-workspace interaction rules:

- keep planned-bill and planned-income models, validators, actions, and ownership
  checks separate; the unified list uses an internal `BILL`/`INCOME`
  discriminant only
- use URL-backed `type=BILL|INCOME` and `status=inactive` filters; omitted type
  means All and omitted status means Active. Composite
  `edit=bill:<id>|income:<id>` state opens locally and is shallowly synchronized
  to the URL without a server navigation
- render Add bill and Add income as tabs in one content-height creation card;
  creation forms omit `isActive` and the server boundary always creates Active
  templates
- fetch both datasets server-side, filter them for the selected view, and render
  bills before income in All views while preserving each type's ordering
- render compact category/subcategory rows with semantic bill/income icons and
  right-aligned due-or-expected day and amount; omit name and status from the
  collapsed presentation and expose lifecycle actions only inside View/Edit
- preserve the selected type/status view across edit, activate/deactivate,
  delete, close, and save redirects
- keep the two persistence mutation paths separate; unifying the page does not
  merge database models or validator interfaces

Import flow should be explicit:

1. upload
2. parse
3. preview
4. validate / map
5. confirm

Forecast UI rules:

- clearly label forecast metrics as estimates
- safe-to-spend must not be shown as an account balance
- show Forecast remaining spend as one combined amount without displaying its
  reserved-bill and variable-spending component amounts beneath the metric
- explainability matters more than cleverness

---

## Formatting + currency display

Locked decision:

- use `Intl.NumberFormat` with `user.currency` for display formatting

Do not store formatted money strings in the database.

---

## Folder / implementation conventions

Preferred structure:

- server actions in `/actions`
- route handlers in `app/api/*/route.ts` when a client workflow needs a server transport boundary
- validators in `/lib/validators`
- auth helpers in `/lib/auth`
- month/date helpers in `/lib/dates`
- forecast helpers in `/lib/forecast`
- import helpers in `/lib/import`

Do not move business logic into large client components.

---

## Deployment assumptions (can change later)

Current assumptions:

- target hosting: Vercel
- public product name: CashContour; official URL: `https://www.cashcontour.com`.
  Vercel redirects `cashcontour.com` to `www.cashcontour.com`.
- Public metadata and discovery rules are centralized under `lib/site/`.
  The official origin is fixed for metadata, canonicals, and sharing URLs;
  only `VERCEL_ENV=production` permits indexing. Preview, Development, and local
  builds use noindex, disallow crawling, and return an empty sitemap. Production
  robots rules exclude `/api/` but permit crawling login to read its noindex.
  The production sitemap includes only `/` and `/demo`; their canonicals omit
  query strings. Login, onboarding, and authenticated layouts/pages use
  noindex, follow. These directives supplement, never replace, authentication.
- Postgres provider: Neon, project `money-tracker-app`
- Git pushes to `main` deploy Production. The exact `mobile-dev` branch is
  excluded from automatic builds. Other eligible branches deploy Preview;
  `codex/preview` is the long-lived testing branch.
  [Deployment rules](DEPLOYMENT.md#deployment)
- Production uses Neon `production` / `neondb`. All previews and local development
  share Neon `preview` / `previewdb`, with preview-only `preview_owner` credentials
  and fictional data. Never copy production records into preview or preview
  records into production; keep the existing test database separate.
- Application runtime uses pooled `DATABASE_URL`. Prisma CLI prefers optional
  direct `DATABASE_URL_UNPOOLED`, falling back to `DATABASE_URL`. Exported values
  win over dotenv files, then `.env.local` wins over `.env`. `APP_ENV=test` uses
  the test file's or explicitly exported test `DATABASE_URL`, ignores non-test
  direct URLs, and fails without an explicit test target.
- Migrations are manual, not part of Vercel builds. Test committed migrations on
  preview and apply backward-compatible changes to production before releasing
  dependent code. Author migrations on disposable development databases, not the
  shared preview database. Code rollback does not roll back database migrations.
- Scope database URLs and NextAuth secrets separately for Production and
  Preview/Development. Preserve production credentials. Register each stable
  testing-branch Google callback on the existing web client. Leave
  `NEXTAUTH_URL` unset on Vercel and preserve preview protection.
- Register `https://www.cashcontour.com/api/auth/callback/google` on the existing
  Google OAuth client, preserving localhost and stable preview registrations.
  Google consent-screen name, homepage, and authorized domain are external
  provider settings; repository branding changes do not update them.
- Release by merging to `main` for a new Production build, not by promoting a
  preview artifact with preview environment configuration.

This is an operational assumption, not a permanent product rule.

---

## Agent execution

Follow [AGENTS.md](../AGENTS.md#execution-and-validation) for routine local
execution, milestone pushes, explicit release approvals, and independent
verification. Keep changes small and use established patterns.

---

## Explicit non-decisions / not locked yet

The following are intentionally **not** committed in this file yet:

- bank sync provider choice
- paid billing provider
- mobile-native architecture
- shared household architecture
- budget / rollover model
- sinking fund model
- notification infrastructure
- background job infrastructure

These can be decided later if and when those features enter scope.

---
