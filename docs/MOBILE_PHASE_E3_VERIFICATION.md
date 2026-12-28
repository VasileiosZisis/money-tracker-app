# Phase E3 Spending habits verification

The owner accepted the Android E2 development milestone at
`f615d6d50ca321fcabfc15eb5b52aebd564722fa` and authorized E3. This candidate
adds Income and spending consistency, Spending composition, and Category
Spending Trends to the authenticated native Insights workspace. E3 awaits
independent implementation review and physical owner retesting.
[E2 acceptance](MOBILE_PHASE_E2_VERIFICATION.md) · [Approved plan](MOBILE_PHASE_E_INSIGHTS_PLAN.md)

## What changed

- Cash flow and Spending habits share 3, 6, and 12 completed-month periods.
  The existing authenticated Insights read supplies each analysis. Aggregate
  cards stay in place during category-only reads for the same account clock
  and period. The trend displays only the matching server selection.
- Income and Spending show separate observed min–max scales, quartile
  bands, exact values at web currency display precision, and server
  variation labels. The completed-month count and negative-result context
  follow server eligibility.
- Composition preserves the server's ranking and percentages, including
  archived activity. Category rows navigate to the corresponding trend.
  Trend inspection and expandable history preserve month, expense type, and
  category on the Transactions round-trip. Changes still opens on the web.

## Samsung owner retest

Use the connected Samsung with **CashContour Dev** at
`http://127.0.0.1:8095` and the fictional E3 review account. The figures
below were checked with the December 2026 fixture in Europe/Chisinau.

| Six completed months through November 2026 | Expected result |
| --- | --- |
| Income consistency | Median €2,150.00, minimum €1,900.00, maximum €2,600.00, middle 50% €2,025.00 to €2,350.00 |
| Spending consistency | Median €1,447.63, minimum €550.00, maximum €2,200.00, middle 50% €1,400.00 to €1,873.81 |
| Negative-result context | 2 months. Both patterns 2, income only 0, spending only 0, neither 0 |
| Composition | €9,045.25 total. Household €6,950.00 and 76.8%, archived Transit €2,050.00 and 22.7%, new Pantry €45.25 and 0.5% |
| Household trend | Typical €1,350.00. December actual €654.12, €695.88 below typical. July category spending €0.00 and total expenses €550.00 |
| Archived Transit trend | Typical €375.00. Inspect November for €600.00 category spending, €2,200.00 total expenses and −€100.00 actual net |
| New Pantry trend | Two completed category months. Typical €22.63, December actual €22.00, €0.63 below typical |
| Unused Recreation trend | No category spending. Eligible months remain available, with €0.00 category spending and the account totals for each month |

1. In **Insights → Spending habits**, confirm six months and the two
   independent scales. Compare the table above. Switch to 3 and 12 and
   confirm Cash flow follows the selected period.
2. Tap archived Transit in the composition. The trend should come into
   view, with **Archived** visible. Open Chart values, inspect November,
   expand monthly history and open November's Transactions. Verify November
   2026, Expense, and archived Transit. Android Back returns to the expanded
   history and November inspection.
3. Use the expense-category picker. With the keyboard open, try `pantry`,
   a query with no results, and `fictional`. Select a result with the
   keyboard open. Check Pantry's limited history and Recreation's zero
   spending. Confirm the shared period and composition stay the same.
4. Repeat inspection and category selection in Light and Dark with normal
   and larger text. Check the long Household name, the independent range
   labels, and the incomplete December bar. At 12 months, inspect an early
   and recent point on Household or Transit.
5. With the review host, switch to `limited`, `current`, `empty` or
   `income-only` and pull to refresh. Limited has two completed months.
   Current-only and empty have no completed consistency statistics.
   Income-only shows €0.00 spending across the range and no completed
   composition. Restore `full` after testing.

The review host switches scenarios with the guarded E3
`review-shell.ps1 -Mode scenario` helper and the fixture
[seed](../tests/postgres/phase-e3-owner-review.sql). The seed is isolated
from the previous owner-review accounts and production data.

## Verification results

| Check | Result |
| --- | --- |
| Automated suites | 359 web and server tests and 124 native tests passed. Native coverage includes fractional and scientific decimal formatting, signed amounts below the currency display unit, equal statistics, archived-category drill filters, month preservation, dense bar spacing and hit tests, and rapid selector cancellation. |
| Guarded PostgreSQL | Fresh schema migration, Phase E and Phase D passed in a disposable local PostgreSQL 17 fixture. Verified TLS rejected the wrong hostname and an untrusted CA. |
| Build and static checks | Web lint, typecheck and production-format build passed. Native lint, typecheck and Android/iOS JavaScript exports passed. |
| Private web parity | Authenticated developer render checks on the same fictional account and six-month selection matched all three analyses across Household, Transit, Pantry and Recreation. |
| Samsung developer checks | Dark at normal text and Light at 130% showed independent ranges, long and archived composition rows, expanded history, and visible results and no-match feedback above the keyboard. Archived November drill-down opened an Expense filter with the correct category and Back restored expanded history. The final bundle preserved the shared period and selected category across section switches and exposed all 13 months. Limited, income-only, current-only and empty scenarios were exercised before restoring full history. |

General review covered aggregate cache retention, picker and category
navigation. Money integrity found that a signed JPY amount below the
display unit needed the same less-than notation as web. The fix passed
focused tests and 1,197 signed-cent comparisons across JPY, EUR, and USD.
Data isolation found no important issues with same-account placeholders,
stale requests, scoped reads or the guarded fixture. The test auditor
rechecked the new precision cases and Samsung navigation evidence.
Mobile UX found that Android's changing refresh wrapper could remount
section content, composition could leave accessibility focus behind, and
a zero reference could be obscured by the solid baseline. It also found
the first bar crowding the monetary axis on Samsung. The final
source keeps each refresh wrapper mounted, directs focus to the category
selector, preserves a dashed zero reference and shares inset bar centers
across display and hit testing. The screen-reader event
was reviewed in source. Physical screen-reader verification remains open.

The fixture's pinned database trust chain was verified for localhost and
127.0.0.1 and is valid through **January 11, 2027 at 18:40 UTC**. The private
tailnet endpoint and CashContour Dev are available. The previously approved
separate web OAuth client configuration was unavailable. Developer web
comparisons used an expiring session scoped to this fictional fixture.
Interactive private web sign-in still requires the separate approved client
configuration.

## Verification boundaries

The guarded Phase E suite continues to compare the seven analyses to the
authenticated web and server results. E3 retains the E1 extreme-precision
limitation. Exact-cent parity against legacy row-order arithmetic above
the documented full-row fallback boundary remains unmeasured.

Keep the [open Phase D observations and release gates](MOBILE_PHASE_D_ACCEPTANCE.md#findings-and-outstanding-observations).
Physical TalkBack, VoiceOver and signed iOS checks, signed-release
performance, dependency advisory review and fresh EAS archive inspection
remain separate verification gates. Production release requires separate
authorization.
