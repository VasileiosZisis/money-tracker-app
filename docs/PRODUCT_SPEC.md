# CashContour Product Spec

## Purpose

This document defines the current CashContour product behavior and scope.

It consolidates the relevant parts of the original Free MVP and next-phase
specifications into one current source of truth. Historical phase documents may
describe earlier implementation stages, but this document describes the product
as it exists now.

For implementation constraints and locked architecture decisions, use
`docs/TECH_DECISIONS.md`.

## Product Goal

CashContour is a manual-first personal finance web app that replaces a
monthly spreadsheet while adding lightweight, explainable planning support.

The app should help a user:

- record income and expenses manually
- understand monthly cashflow
- plan for expected bills and expected income
- estimate remaining monthly spending
- make safer daily spending decisions
- import and export transaction data

The app remains single-user, single-currency, web-first, and intentionally
simpler than a full accounting or budgeting suite.

## Product Principles

- Manual data is the source of truth.
- Actual totals come only from transactions.
- Planning metadata stays separate from actual transactions.
- Forecast calculations must be deterministic and explainable.
- Users explicitly control whether planned items are received, paid, skipped,
  or linked to transactions.
- Do not use fuzzy automatic matching.
- Forecast values are estimates, not bank balances or guarantees.
- Keep common workflows fast and understandable.

## Current Implemented Scope

### Public Identity And Discovery

- The product name is CashContour and the official URL is
  `https://www.cashcontour.com`; the bare domain redirects to `www` in Vercel.
- The homepage and public demo are indexable on Vercel Production, have
  separate canonical URLs without query parameters, and provide branded
  Open Graph and Twitter/X cards with a shared image.
- The sitemap contains only the homepage and demo. Login, Setup, and app
  workspaces use `noindex, follow`. Previews and local environments are not
  indexable and do not advertise sitemap entries.
- Browser titles identify the current workspace and CashContour. The homepage
  retains CashContour — Personal money tracking, and the 404 page retains
  Page not found — CashContour with native noindex handling.

### Public Homepage

- `/` renders a public CashContour introduction for signed-out visitors.
  Signed-in visitors are redirected server-side to `/dashboard`; the app's
  existing setup gate sends them to `/setup` if onboarding is incomplete or
  their account time zone is not confirmed.
- Its five editorial sections introduce transaction tracking, monthly planning,
  and historical Insights, followed by a closing invitation without a footer. Floating
  previews show static fictional EUR examples without visible Sample data labels; the homepage
  does not load personal account data or run financial calculations.
- A static demo graph image appears above the closing heading; its September
  example is explicitly marked incomplete.
- Sign in and Get started link to `/login`, which retains the existing Google
  sign-in and authenticated-user redirects to setup or the dashboard.
- Try demo opens `/demo`; Explore transactions, Explore planned items and Explore
  Insights open `/demo?view=transactions|planned|insights` respectively. The
  Insights preview links also open demo Insights. How it works scrolls to
  tracking; header Insights scrolls to the Insights section. These anchors use
  smooth scrolling unless reduced motion is preferred.
- The homepage uses a fixed dark/off-white/mint palette independently of saved
  app theme preferences and has no theme toggle. App and demo theme controls
  retain their existing behavior.
- Subtle once-per-view reveals and restrained desktop scroll movement enhance
  the page. Initially visible content stays visible; offscreen content is prepared
  before revealing, and keyboard focus immediately reveals pending content.
  Mobile has no parallax, reduced-motion preferences disable animation,
  and all content and navigation remain available without JavaScript.

### Public Not-Found Page

- Unmatched public URLs render a branded CashContour 404 page through Next.js's
  native root not-found convention, retaining its status and noindex handling.
- The page shows 404, Page not found, The page you’re looking for doesn’t exist
  or has moved, and a Back to home button. The button and header branding open
  `/`; there are no account queries or personalized recovery destinations.
- Its fixed navy/mint palette is independent of saved app themes. The page is
  server-rendered, readable without JavaScript and responsive on short screens.
- Its title is Page not found — CashContour. Existing protected-route login and
  setup gates remain in effect before the not-found presentation.

### Public Interactive Demo

- Try demo links on the homepage and login page open `/demo` without signing in.
- Four URL-backed views (`view=dashboard|transactions|planned|insights`) use
  fictional EUR records and a fixed UTC example date of September 15, 2026.
  The sample includes 24 completed months and an incomplete September.
- Visitors can create, edit, delete, and filter transactions; pay/receive,
  skip, link, and undo seeded planned items; and explore recalculated Dashboard,
  Total Balance, spending breakdowns, Needs Attention, and Insights.
- Demo changes use per-tab `sessionStorage`, survive navigation and reload,
  and disappear when that tab's session ends. Reset demo restores the original
  sample and default controls. Invalid stored data restores the sample with a
  notice; unavailable storage falls back to memory until reload.
- Demo financial calculations and validation run on the server. No guest
  accounts or database records are created or accessed, and demo edits never
  transfer into a registered account. Signed-in visitors also see only sample data.
- Demo workspaces reuse the real app's sidebar shell, contextual bar, Dashboard
  composition, transaction/planned rows, and Insights sections. Sidebar links
  remain inside the demo; Categories, Settings, identity, and Sign out are hidden.
  Monthly planned handling is available from both Dashboard and Planned items.
  The contextual date stays fixed, and a compact banner hosts demo controls.
- The demo banner identifies sample data, the example date, EUR, and UTC.
  Create your account follows the existing Google login/setup flow.
- Categories, planned templates, and the sample opening adjustment are fixed.
  Their management, account settings, and CSV workflows require an account.
  The demo calendar is September 2024 through September 2026; actual record dates
  stop at the September 15 example date. The demo allows at most
  500 transactions and one occurrence per template/month.

### Authentication And Setup

- Google OAuth through NextAuth is the only authentication method.
- `/login` presents a public CashContour sign-in area on a fixed navy/mint
  palette independent of saved app theme preferences. Desktop adds editorial
  copy and homepage notebook artwork; below 1024px only the header and focused
  sign-in area remain. It has no theme toggle or marketing cards.
- Continue with Google retains the Google OAuth flow with `/dashboard` as its
  callback destination. Try demo opens `/demo`; the branding and Back to home
  link open `/`. The page title is Sign in — CashContour.
- An OAuth error parameter shows the accessible inline message Google sign-in
  could not complete, followed by Please try again. The sign-in and demo
  controls remain available for retry or exploration.
- Visiting `/login` with an authenticated user record redirects to `/dashboard`
  when setup is complete and a time zone is confirmed, or `/setup` otherwise.
- Brief CSS entrance motion respects reduced motion and immediately reveals
  content on keyboard focus. The page remains readable without JavaScript and
  allows natural scrolling on short screens.
- First login requires setup before the authenticated app can be used.
- Setup uses a centered single form on the fixed CashContour navy/mint palette,
  with the actual logo linked home and no artwork, cards or theme toggle. Saved
  app theme preferences are retained. Currency, time zone and optional starter
  categories remain together rather than becoming separate wizard steps.
- The first-time heading is Set up your / workspace; completed accounts missing
  a confirmed time zone see Confirm your / time zone with only the time-zone field.
  Errors remain inline alerts, and short screens scroll naturally without entrance
  animation. The page remains readable and real submission works without JavaScript;
  without browser detection, users select their time zone explicitly.
- Setup includes:
  - choosing a base currency
  - confirming an account time zone suggested from the current browser
  - optionally creating default categories
  - marking setup complete
- Unauthenticated users visiting protected routes are redirected to `/login`.
- Authenticated users without completed setup or a confirmed time zone are
  redirected to `/setup`.
- Authenticated users with completed setup are redirected away from `/setup`
  to `/dashboard`.

### Local Development Setup Preview

- `/dev/setup` previews the current first-time setup and time-zone-only update
  without creating an account or changing onboarding status. It is available only
  under local development (`NODE_ENV=development`, `VERCEL` unset), otherwise 404.
- The authenticated sidebar exposes Development → Setup preview locally. Direct
  preview access requires no sign-in and uses fictional EUR values, the browser's
  suggested time zone and checked starter categories.
- Switching versions and Reset preview restore fields and clear feedback. Show
  error exercises the matching setup notice. Valid submission displays Preview
  complete — no account changes were saved; invalid input shows setup validation.
  Changes last only while the mounted preview is open and never reach account actions.
- The preview shares the real setup UI and fixed navy palette, has noindex
  metadata and disables simulated submission until JavaScript is ready. Back to
  dashboard follows the existing authentication/setup gates.

### Currency And Dates

- Each user has one ISO 4217 base currency.
- Each user has one confirmed IANA account time zone.
- All amounts are assumed to use that currency.
- No FX conversion is performed.
- The account time zone is the authority for today, current-month defaults,
  forecasts, planned-item status, and date-sensitive validation on every device.
- Users can change the account time zone from Settings. The app refreshes
  server-rendered date-sensitive data when the account-local date crosses midnight.
- Transaction dates use a local date string in `YYYY-MM-DD` format.
- Month filtering uses local-date string boundaries.

### Categories And Subcategories

- Categories are either `INCOME` or `EXPENSE`.
- Users can create and rename categories.
- Categories can be archived or restored.
- Archived categories remain attached to existing records but are hidden from
  new-entry forms by default.
- Subcategories belong to one category and provide optional finer classification.
- A transaction or planned item can only use a subcategory from its selected category.
- Newly created, renamed, or imported category and subcategory names use sentence
  case while preserving whitespace-delimited all-caps words.
- Category and subcategory duplicate checks ignore case within their existing
  uniqueness scopes. Existing stored names are not rewritten automatically.
- The Categories page keeps category creation in a left workspace column and
  shows one unified category list in the right column.
- The list defaults to all active categories, can be filtered by Income or
  Expense type, and can switch between Active and Inactive status.
- Category rows use the same income/expense icon language as transactions and
  show subcategory names on a secondary line separated by ` / `.
- A collapsed category exposes `View/Edit`. Its expanded editor stages category
  and subcategory renames, additions, and removals for one atomic save.
- Category editors open immediately in local client state, with only one editor
  open at a time and shallow URL synchronization for deep-link compatibility.
- Active categories expose Archive in the editor; inactive categories expose
  Restore. Category type cannot be changed during editing.

### Transactions

Transactions are the only source of actual income and expense totals.

Transaction fields:

- type: `INCOME` or `EXPENSE`
- positive decimal amount
- local date in `YYYY-MM-DD`
- category
- optional category-scoped subcategory
- optional source
- optional note

Users can:

- create transactions
- edit transactions
- delete transactions
- filter by month, type, category, and subcategory

Transaction-page interaction rules:

- Add Transaction defaults to Expense and lists only active categories matching
  the selected transaction type. Changing type immediately clears category and
  subcategory selections while preserving date, amount, source, and note.
- Category selection remains required. When the selected type has no available
  categories, the selector shows `No expense categories available` or
  `No income categories available`, and submission requires a valid category.
- Existing transaction editors retain their matching category and subcategory,
  including the currently assigned category when it is archived.
- Month selection is applied independently from the optional type, category,
  and subcategory filters.
- Resetting advanced filters preserves the selected month.
- Type limits the available categories, and category limits the available
  subcategories.
- A collapsed transaction exposes a `View/Edit` action; deletion remains
  available inside the expanded editor. The category remains the primary label.
  The secondary line shows the available subcategory, Source and Note in that
  order, and wraps when needed.
- Transaction editors open immediately in local client state, with only one
  editor open at a time and shallow URL synchronization for deep links.
- The expanded editor disables Save changes until at least one submitted field
  differs from the stored transaction.
- Deletion rejects a stale editor when the transaction or its associated
  planned occurrence context has changed. A current deletion still restores
  an associated planned occurrence to unhandled and retains its template.

All transaction operations are scoped to the authenticated user.

### Insights

`/insights` is a historical analysis workspace. It helps users understand
monthly cashflow and category behavior without presenting historical results as
a budget, recommendation, or amount available to spend.

On the E4 Android development candidate, native Insights opens Cash flow
with a six-completed-month default and the same server results as web. Native
inspection starts on the incomplete current month when available. It retains
the inspected month across periods while that month is eligible and opens
Transactions for both types and all categories in that month. Spending habits
uses the same shared history period.
Composition selects the corresponding category trend. Trend inspection and
monthly history link to Transactions filtered to that expense category and
month. Native Changes contains Drivers of change, Unusual months and
Year-over-year patterns. Drivers has independent one-, three- and six-month
comparison windows and remembers the chosen month pair in one-month mode.
Unusual months uses the shared history period and opens Transactions with
the finding's month, type and category when applicable. The annual view uses
two fixed trailing years of completed history. Section and inspection state
stay in the active account workspace when returning from a drill-down.

The contextual app bar identifies the route. **Cash flow** contains Monthly
result. **Spending habits** contains Income and spending consistency, Spending
composition, and Category Spending Trends. **Changes over time** contains
Drivers of change, Unusual months, and Year-over-year patterns. Card titles
and their controls sit inside their cards.

The URL-backed Shared history period control sits in the Monthly result card and applies to
Monthly result, composition, consistency, unusual months, and category analysis.
Drivers and Year-over-year retain independent comparison controls and ranges. The separate Expense category control
appears only with Category Spending Trends and
affects its trend, metrics, and monthly history. Both forms preserve the other
Insights and Drivers selections; Drivers retains its own comparison controls and
Year-over-year retains its fixed trailing-year ranges.

Users can compare 3, 6, or 12 completed months. The page also shows the current
account-local month as an incomplete comparison. Its overall analysis remains
available without selecting a category and includes:

- a compact monthly income-versus-expenses trend chart with result context
- typical monthly result using the median of eligible completed months
- the break-even gap when that typical result is negative
- positive, negative, and break-even completed-month counts

The overall baseline starts with the user's first actual transaction. Completed
months after that first activity remain part of the selected history, including
months with no transactions. The current month does not contribute to the
median, break-even gap, or outcome counts.

The page also shows spending composition across the selected completed months,
independently of category selection. It includes:

- total actual expenses for the completed period
- expense totals and percentage share by category
- every category with activity, ranked from largest to smallest
- archived categories when they contain spending in the completed period

The current incomplete month is excluded from composition. Categories without
spending are omitted, and a period without completed expenses shows an empty
state instead of zero-filled category data.

Drivers of change compares the latest completed months with the immediately
preceding equal-length period and remains available without selecting a
category. It defaults to the latest three completed months versus the previous
three, falls back to one-versus-one when needed, and offers six-versus-six once
twelve completed tracked months exist. Month-to-month mode also lets the user
choose from the latest eleven valid consecutive completed-month pairs within
the bounded Insights history. It includes:

- previous-period and recent-period average monthly expenses
- the signed change between those monthly averages
- signed expense changes by category, ranked by absolute magnitude
- each changed category's contribution to the overall expense change
- archived categories and categories appearing in only one compared period

Tracked months without expenses remain part of each period's average. The
current incomplete month and periods beginning before tracking started are
unavailable. Drivers uses its own 1, 3, or 6-month comparison length rather
than the shared Insights period. Historical month selection applies only to
month-to-month mode; 3- and 6-month comparisons always end with the latest
completed month. When the average monthly total is unchanged but category
allocation moved, the category changes remain visible and contribution
percentages are unavailable.

Income and spending consistency uses the shared 3, 6, or 12 completed-month
period and remains available without selecting a category. With at least three
eligible completed months, it shows:

- median monthly income and spending
- observed minimum-to-maximum and middle-50% ranges
- neutral Low, Moderate, High, Intermittent, or no-activity variation context
- counts describing whether negative-result months coincided with
  below-typical income, above-typical spending, both, or neither

Variation uses the Decimal-safe coefficient `(Q3 - Q1) / (Q3 + Q1)`, with Low
at 10% or less, Moderate above 10% through 25%, and High above 25%. Quartiles
use linear interpolation. Valid zero-activity months after tracking began are
included, while the current incomplete month is excluded. With fewer than
three eligible completed months, the section shows an insufficient-history
state instead of variation labels.

Unusual months uses the shared 3, 6, or 12 completed-month period and remains
independent of category selection. With at least six eligible completed months,
it identifies:

- unusually high or low total spending
- unusually low income or monthly result
- unusually high or low spending within established expense categories

Detection uses linearly interpolated quartiles and Tukey fences: a value must
fall below `Q1 - 1.5 x IQR` or above `Q3 + 1.5 x IQR`, and must differ from the
median by at least 25%. When the median is zero, any non-zero difference that
crosses the fence satisfies the materiality rule. Category observations also
require at least six eligible months and spending activity in at least three of
them. Category history begins no earlier than account tracking and the
category's account-local creation month; valid later zero-spend months remain
included.

The current incomplete month is excluded. Findings are descriptive, use neutral
styling, show the actual and median amounts, and link to the relevant month,
transaction type, and category filters on Transactions. When the selected
history is too short or no values cross the rule, the card shows a focused
neutral state rather than making an unusual-month claim.

Year-over-year patterns compares the latest 12 completed months with the
immediately preceding 12 completed months. It remains independent of the shared
Insights period, category selection, and Drivers controls, and requires 24
completed tracked months. It shows:

- previous and recent annual income, spending, and result totals
- signed annual changes, plus percentage changes for income and spending when a
  non-zero previous total exists
- every expense category with a non-zero tracked annual change, ranked by
  absolute change with alphabetical tie-breaking

Category rows include archived categories and categories active on only one
side. A category created after the previous trailing year began remains visible
with `Partial history`; transactions before its account-local creation month do
not enter its category totals, and its percentage change is unavailable. A
fully comparable category with zero previous spending also omits the percentage
rather than displaying an infinite increase.

The comparison uses actual transactions and Decimal arithmetic, includes valid
zero-activity months after account tracking began, and excludes the current
incomplete month. With less than 24 completed tracked months it shows an
insufficient-history state. When annual summary data is available but category
totals are unchanged, the summary remains visible with a focused category state.

Users can optionally select an active or archived expense category. Category
analysis includes:

- a monthly category-spending chart
- typical monthly spend using the median of completed comparison months
- actual category spending for the current month
- the amount above, below, or equal to typical spending
- monthly category spend, total expenses, and actual net context
- links to the corresponding filtered Transactions view

Months from the category's creation month onward remain part of its history,
including months with zero spending. Fewer than three completed months is
clearly labeled as limited history. Insights uses actual transactions only and
does not alter or replace Safe to spend.

### CSV Import

The CSV preview and confirmation endpoints require a signed-in account that has
completed setup and confirmed a time zone.

The import flow is manual and explicit:

1. Upload CSV.
2. Parse rows.
3. Preview results.
4. Validate rows and resolve categories/subcategories.
5. Confirm import.

Required CSV fields:

- `localDate`
- `type`
- `category`
- `amount`

Optional fields:

- `subcategory`
- `source`
- `note`

Legacy CSV files using a `tag` or `tags` header remain import-compatible; new
exports and user-facing terminology use `subcategory`.

Rules:

- Invalid rows must be shown clearly.
- The preview and confirmation accept up to 10,000 data rows per CSV batch.
- Unknown categories can be mapped or created before confirmation.
- Imported rows become normal transactions.
- Import does not overwrite existing transactions.
- Duplicate prevention is limited to the current confirmation flow. Web
  and native count exact field matches from the preview onward. Distinct
  Source and Note values can contain literal pipes and are compared
  separately. A deliberately new import can record identical transactions.
- No fuzzy historical deduplication is performed.

### CSV Export

- Users can select a month and download its transactions as CSV.
- Export includes only the authenticated user's records.
- Exported transaction data includes date, type, category, amount, source, and
  note, with additional supported classification fields where applicable.
- The lossless export preserves literal text and exact amounts for re-import.
  Web and native Settings show “Spreadsheet apps may treat some text as formulas
  or change dates, amounts and identifiers.” before download, save, or share.

### Planned Items Workspace

`/planned` is the canonical workspace for both planned bills and planned income.
It uses a 300px creation column beside one filterable planned-items list. The
creation card has Add bill and Add income tabs, with Add bill selected by
default. New templates are always active.

The list supports All, Bill, and Income type views plus Active or Inactive
status. All active items are shown by default; bills appear before income while
each type retains its own day/name ordering. Only one item editor can be open at
a time; it opens immediately in local client state and shallowly synchronizes
its composite edit value to the URL. Rows show the category and optional subcategory beside a red bill or
green income icon, with the due or expected day above the amount at the far
right. Planned-item names and active/inactive labels are omitted from collapsed
rows. Collapsed rows expose only View/Edit; expanded editors keep Name editable
and provide Delete plus Activate or Deactivate. `/planned-income` remains a
protected compatibility route and redirects to `/planned?type=INCOME`,
including translation of legacy edit links.

### Planned Bills

A planned bill is a reusable monthly expense template.

Template fields:

- name
- optional source for generated transactions
- optional note for generated transactions
- positive decimal amount
- expense category
- optional subcategory from that category
- due day from 1 through 28
- active state

Users can create, edit, activate/deactivate, and delete templates in the unified
`/planned` workspace.

Monthly state belongs to `PlannedBillOccurrence`:

- `PAID`
- `SKIPPED`

Rules:

- An active unhandled bill remains reserved in the selected-month forecast,
  even after its due date.
- Mark paid creates a normal expense transaction and records the occurrence as
  generated.
- Link existing transaction records the occurrence as paid without creating a
  duplicate transaction.
- Skip excludes the bill from that month's forecast without creating a
  transaction.
- Undo generated payment deletes the generated transaction.
- Undo linked payment keeps the existing transaction and removes only the
  occurrence.
- Deleting a linked transaction makes the planned bill unhandled again.
- Generated transactions inherit the planned bill category, optional subcategory,
  Source, and Note. The planned bill name remains the template identity and is
  not copied into transaction Source.
- No automatic transaction matching is performed.

### Planned Income

Planned income is a reusable monthly expected-income template.

Template fields:

- name
- optional source for generated transactions
- optional note for generated transactions
- positive decimal amount
- income category
- optional subcategory from that category
- expected day from 1 through 28
- active state

Users can create, edit, activate/deactivate, and delete templates in the unified
`/planned` workspace. `/planned?type=INCOME` opens the income-only list view.

Monthly state belongs to `PlannedIncomeOccurrence`:

- `RECEIVED`
- `SKIPPED`

Rules:

- Active unhandled planned income remains pending for the selected month.
- Mark received creates a normal income transaction and records the occurrence
  as generated.
- Link existing transaction records the occurrence as received without
  creating a duplicate transaction.
- Skip excludes the item from pending planned income without creating a
  transaction.
- Undo generated receipt deletes the generated transaction.
- Undo linked receipt keeps the existing transaction and removes only the
  occurrence.
- Deleting a linked transaction makes the planned income unhandled again.
- Generated transactions inherit the planned income category, optional
  subcategory, Source, and Note. The planned income name remains the template
  identity and is not copied into transaction Source.
- No automatic transaction matching is performed.

### Forecast

Forecast results are computed on demand and are not stored.

Core formulas:

```text
netLeftNow = incomeSoFar - expenseSoFar
forecastRemainingSpend = unpaidPlannedBills + variableCategoryForecast
safeToSpend = netLeftNow - forecastRemainingSpend
dailySafeSpend = safeToSpend / remainingDaysIncludingToday
weeklySafeSpendDays = min(7, remainingDaysIncludingToday)
weeklySafeSpend = safeToSpend / remainingDaysIncludingToday * weeklySafeSpendDays
projectedEndOfMonthNet = netLeftNow + pendingPlannedIncome - forecastRemainingSpend
currentDailyPace = selectedMonthVariableExpensesSoFar / elapsedDays
historicalDailyPace = trailingUsableMonthVariableExpenses / trailingUsableMonthCalendarDays
historicalExpenseToDate = historicalDailyPace * elapsedDays
spendingPacePercentage = (currentDailyPace - historicalDailyPace) / historicalDailyPace * 100
plannedIncomeRealization = actualReceivedPlannedIncome / totalActivePlannedIncome * 100
```

Rules:

- Safe to spend excludes pending planned income.
- Projected month-end net includes pending planned income.
- Variable spending uses up to six recent full usable months where available.
- A historical month is usable when it contains at least one eligible variable
  expense transaction.
- Planned-bill categories are excluded from variable forecasting to avoid
  category-level double counting.
- Forecast confidence is Low for 0-2 usable months, Medium for 3-5, and High for
  6 or more; current-month run rate and no-data fallbacks are Low.
- Past months use completed-month behavior.
- Current month is the primary planning context.
- Negative safe-to-spend and daily-safe-spend values remain visible.
- Weekly safe-to-spend uses up to the next seven remaining days, preserves
  negative values, and returns zero after a month is complete.
- Spending pace compares actual variable expense per elapsed day with actual
  variable expense per calendar day across up to six usable trailing full
  months. Active planned-bill categories are excluded from both inputs.
- Spending pace is available for current and completed past months. Future
  months and months without a usable historical baseline are unavailable.
- Spending pace direction is above, below, or on pace after rounding the
  percentage difference to one decimal place.
- Its current-month above-usual Needs Attention item compares exact recorded
  variable expenses through today with the existing historical daily pace
  multiplied by elapsed days including today. Historical pace retains its
  existing four-decimal precision; the comparison amount is formatted in the
  user's currency only for display. No historical comparison is available
  without a positive baseline or for a future month.
- Planned-income realization uses actual transaction amounts from received
  linked/generated occurrences over every active planned-income template amount
  for the selected month. Pending and skipped templates remain in the denominator.
- Realization can exceed 100% and is rounded to one decimal. It is shown for
  current and completed past months; future months are Not started and months
  without active planned income are Unavailable.

### Total Balance

Total Balance is a completed-month historical ledger shown before Monthly
Snapshot. It is calculated from actual transactions and positive balance
adjustments; it is not a bank-synced balance or reconciliation system.

For a selected completed period, it shows:

- starting balance from all earlier activity
- net change inside the period
- ending balance
- one monthly ending-balance point for every month, including inactive months

Supported periods are current year, trailing 3/6/9/12 completed months,
previous 1/2/3 full years, all time, and custom inclusive month or full-year
ranges. All time is the default. Current and future months and incomplete years
are rejected. Total Balance selection remains independent from the Monthly
Snapshot month.

Users can add positive money adjustments for completed months, then review,
edit, or delete them inline. Add, management, and edit disclosures switch
immediately through one mutually exclusive local client state while shallowly
synchronizing their URL value. Adjustments are useful for opening balances and
previously untracked money. They affect Total Balance only and never increase
transaction income or alter monthly totals, planned items, safe-to-spend, or
forecast calculations. Add money, adjustment management, and adjustment editing
are mutually exclusive disclosures so only one workflow is open at a time.

Empty states distinguish no completed history from a current-year range with no
completed month. A selected period with no new activity still shows carried
balances when earlier activity exists.

### Dashboard

**Overview** groups the independent Total Balance and Monthly Snapshot sections
with Monthly Spendings. **Outlook** contains Planning & Forecast, including
Needs Attention. **Activity** contains Transactions & Plans.

Monthly Snapshot supports a selected month and includes:

- actual income total
- actual expense total
- net left now
- safe to spend
- daily safe spend
- weekly safe spend
- spending pace amount and direction
- planned-income realization percentage with actual-versus-planned amounts
- forecast remaining spend
- current-month forecast confidence
- planned income status and actions
- planned bill status and actions
- recent transactions
- monthly cashflow context
- selected-month actual spending by category and subcategory

The spending breakdown uses actual expense transactions only. Planned bills
appear in the breakdown only after they are represented by a normal transaction.

The dashboard uses one Planned Items card with Planned Bills on the left and
Planned Income on the right, plus one View all action linking to `/planned`. At
widths below 1280px, the card moves below Recent Transactions and takes the full
row; its two sections stack with bills first on small screens.

The Planned Bills section lists only active, unhandled bills. Paid and skipped
occurrences remain available on `/planned` and are omitted from the dashboard
list. The Planned Income section lists only active, unhandled income. Received
and skipped occurrences remain available on `/planned?type=INCOME` and are
omitted from the dashboard list and section summary. When active income exists
but every item is handled, the section shows an `All planned income handled`
empty state.

Planned item statuses include applicable states such as:

- upcoming
- due today
- overdue
- paid/received
- skipped
- passed for completed historical months

### Needs Attention

The dashboard includes a read-only Needs Attention panel. It shows up to six
deterministic signals ordered by urgency.

Implemented signals include:

- overdue planned bills
- overdue planned income
- planned bills due today
- active, unhandled planned bills due within the next three days of the selected
  current month
- planned income expected today
- negative safe to spend
- negative safe to spend while income remains pending
- current-month spending pace above its usable historical baseline
- stale transaction entry
- low forecast confidence

The above-usual spending pace signal explains the month-to-date comparison:
`By day 15, variable spending is €600 versus approximately €450 at your historical
pace—33.3% above usual, based on 6 historical months. Active planned-bill
categories are excluded.` It appears only for the current month when the
existing pace rules identify above-usual spending. The Spending pace metric
stays compact. This comparison is descriptive history, not a budget or spending
limit, and is also used by the fictional public demo.

The panel does not perform automatic corrections or matching.

## Routes

### Public

- `/`
- `/login`
- `/demo`

### Setup

- `/setup`

### Authenticated App

- `/dashboard`
- `/transactions`
- `/insights`
- `/categories`
- `/planned`
- `/settings`

`/planned-income` remains an authenticated compatibility redirect to the income
view of `/planned`; it is not a separate workspace.

`/settings` is the single user-facing workspace for Account time zone, Import,
Export, and Theme. Its compact section links scroll to four sections rendered on
the same page. Import and Export do not have standalone user-facing routes.

Authenticated web routes require login, completed setup, and a confirmed
account time zone, except `/setup` during onboarding or the one-time time-zone
update.

## Approved Native Mobile Milestone

The signed standalone Android app is operational for the approved production
owner. Google sign-in opens the same account as the web app. Users finish
incomplete setup through the existing web flow. The account tab shows account
preferences and setup status. Sessions restore on reopening and device logout
revokes the native session. After setup, Dashboard shows the current account
month's actual income, expenses, and net. Transactions lists history with
month, type, category, and subcategory filters and paginated results. History
retains archived classifications.

Add Expense records an online expense using the account-local default date,
an active expense category, and optional subcategory, Source, and Note. The
record appears in native and web history, and the dashboard refreshes its actual
totals. If a save is interrupted, the same submission can be retried safely
while the draft is available. The Transactions view helps resolve a previous
save before allowing a replacement.

The December 6, 2026 acceptance includes a matching web transaction, real
account reads, and the session lifecycle. The signed iOS device and public
distribution gates remain future work.
[Completed MVP reference](MOBILE_IMPLEMENTATION_PLAN.md) ·
[Production acceptance](DEPLOYMENT.md#december-6-2026-acceptance)

### Native Phase B development milestone

The Phase B checkout adds authenticated expense and income entry, transaction
detail, editing and deletion, and category and subcategory management. History
keeps archived assignments and independent classification filtering. A
transaction draft can open category management and return with the draft
preserved. Category edits apply staged subcategory changes together.
Interrupted writes can be verified before sending any replacement. The owner
formally accepted Phase B on the development branch. [Phase B acceptance](MOBILE_FEATURE_PARITY_PLAN.md#b--transactions-and-category-management)

### Native Phase C development milestone

The Phase C development implementation provides a live Dashboard with independent
completed-ledger and monthly selection, exact chart inspection, forecast
and pace, Needs Attention, read-only planned summaries, and navigation to
real transactions. Positive completed-month adjustments affect only Total
Balance. Existing adjustment editors use record revisions, and native
writes also support durable reconciliation. The owner formally accepted
implementation revision `ea52f5eb00701fdcf7d6c8162d128ea8ac95f985` on
`mobile-dev` on December 14, 2026. The production Android pilot keeps its
existing API contract. [Phase C review history and release gates](MOBILE_FEATURE_PARITY_PLAN.md#c--financial-dashboard)

### Native Phase D development milestone

The Phase D checkout adds Monthly and Manage plans in the Planned workspace.
Both financial types support recurring templates, explicit generation and
linking, monthly skip, and origin-aware undo. Dashboard plan rows and
applicable Needs Attention entries open the same monthly details. Whole-month
pending totals remain visible when the list is filtered. Historical handled
occurrences remain available for inactive templates. The current recurring
amount and the actual transaction amount are labeled separately.

Template deletion removes its monthly occurrence records and keeps existing
actual transactions. Shared web and native revisions protect confirmations
when the plan, selected month, candidate or associated transaction changes.
Confirmed saves and matched recorded receipts show success feedback on the
workspace or detail that opens after navigation. In-place receipt checks
report their outcome where the user verified the change.
The owner accepted the Android development milestone on December 18, 2026,
with the documented unobserved scenarios open. Production release remains a
separate decision. [Phase D acceptance evidence](MOBILE_PHASE_D_ACCEPTANCE.md)
[Phase D acceptance](MOBILE_FEATURE_PARITY_PLAN.md#d--planning)

### Native Phase E development milestone

Native Insights presents all seven accepted historical analyses using the
shared server calculations. The owner accepted consolidated Phase E at
`fdfea859d45af5afcbb4ed8b619c0aea78c5738b` after six focused E4 checks.
[Phase E verification and acceptance](MOBILE_PHASE_E4_VERIFICATION.md#formal-owner-acceptance)

### Native Phase F development acceptance

The Phase F development work brings account time-zone editing, device
appearance, CSV import and selected-month export to native Settings. Users
review columns and classifications before confirming CSV import. They can
verify an interrupted confirmation from Settings. The selected-month export
offers platform save or share and retains the web CSV format. The owner
accepted Phase F and consolidated native parity (Phases A–F) at
`3011a01b7a04d957f7599f287355983f8acb9f9b` after six focused checks.
[Phase F verification and acceptance](MOBILE_PHASE_F_VERIFICATION.md#formal-owner-acceptance)

## Open Roadmap

The [roadmap](ROADMAP.md) tracks open product ideas. The
[native feature-parity plan](MOBILE_FEATURE_PARITY_PLAN.md) tracks which
authenticated web workflows are planned for native.

Current candidates include:

- opt-in run-rate warnings for user-selected expense categories
- month-end review with recorded results, spending-change explanations, and unresolved planned items

Roadmap ideas are not implementation requirements until explicitly selected.

## Explicitly Out Of Scope

Do not implement without an explicit product decision:

- bank syncing
- multiple accounts or bank reconciliation
- multi-currency transactions or FX conversion
- advanced recurrence beyond monthly planned templates
- fuzzy or automatic transaction matching
- category budgets, envelopes, or rollover budgets
- sinking funds or reserve-fund accounting
- shared household or multi-user collaboration
- paid plans, billing, or subscriptions
- AI categorization or AI forecasting
- product background jobs, reminders, or notification delivery
- investment, net-worth, or subscription-cancellation workflows

## Data And Security Requirements

- Store money using Postgres `numeric(14,2)` and Prisma `Decimal`.
- Never use floating-point arithmetic for money.
- Derive `userId` from the authenticated session.
- Never trust a client-provided `userId`.
- Every database query and mutation must be scoped to the authenticated user.
- Verify ownership before reading, updating, linking, or deleting an entity by
  ID.
- Keep database access server-side.
- Validate mutations server-side using Zod.

## Product Acceptance Criteria

- Authentication and setup enforcement work for every protected route.
- Users cannot access another user's data.
- Category and subcategory relationships remain valid.
- Transaction totals are correct for any selected month.
- Insights calculations are user-scoped, Decimal-safe, and exclude the current
  month from typical-result and typical-spend medians.
- Imported rows behave like manually created transactions.
- Planned bills do not double-count paid or skipped monthly occurrences.
- Planned income changes projection without inflating actual income before it
  is received.
- Linked existing transactions do not create duplicates.
- Forecast values are deterministic and explainable.
- Total Balance includes completed activity and carries balances across inactive
  months without changing transaction totals or forecasts.
- Balance-adjustment reads and mutations are scoped to the authenticated user.
- Safe to spend is clearly presented as an estimate, not an account balance.
- Currency formatting follows the user's configured currency.
- All date-sensitive defaults and calculations follow the user's configured
  account time zone rather than the deployment server time zone.
- The app remains responsive and follows `docs/DESIGN_SYSTEM.md`.
