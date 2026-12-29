# Phase E3 Spending habits verification

The owner accepted the Android E2 development milestone at
`f615d6d50ca321fcabfc15eb5b52aebd564722fa` and authorized E3. This candidate
adds Income and spending consistency, Spending composition, and Category
Spending Trends to the authenticated native Insights workspace. The original
E3 candidate passed independent review and the owner completed the Samsung
review. The corrected candidate awaits independent review and focused owner
retesting before formal acceptance.
[E2 acceptance](MOBILE_PHASE_E2_VERIFICATION.md) · [Approved plan](MOBILE_PHASE_E_INSIGHTS_PLAN.md)

## Owner review of the original E3 candidate

The owner rated all 14 areas Satisfactory at
`bdaa770f13176d630a1d65def548a61c90dad5b1`.

| Area | Owner result | Area | Owner result |
| --- | --- | --- | --- |
| Overall appearance | Satisfactory | Searchable category picker | Satisfactory |
| Period controls | Satisfactory | Category eligibility | Satisfactory |
| Income and spending consistency | Satisfactory | Monthly history and drill-down | Satisfactory |
| Negative-result context | Satisfactory | Themes and larger text | Satisfactory |
| Spending composition | Satisfactory | Limited and empty account histories | Satisfactory |
| Composition navigation | Satisfactory | Responsiveness | Satisfactory |
| Category trend chart | Satisfactory | Overall satisfaction | Satisfactory |

The owner requested two visual corrections. Both still require the focused
owner retest below.

| Finding | Cause and correction |
| --- | --- |
| E3-R01 · Oversized expense category selector | On the baseline Samsung at 130% text, the outlined control was about 94 dp tall for the fictional Household name. The shared labeled selector let the value wrap without a line limit, with the field label inside the outline. Category Spending Trends now opts into a reusable compact value treatment. The field label sits outside the outline, the closed name is one line with ellipsis at normal text and at most two lines at enlarged text, and Archived is shown separately. The fixed indicator, at least 48 dp touch target, full accessible name, and full searchable picker row are preserved. |
| E3-R02 · Horizontal-axis labels | The baseline used a fixed gap estimate without measuring rendered labels, and its first and last text anchors could shift their visual centers toward neighboring bars. The 12-month Samsung capture reproduced the displaced end labels and sparse repeated-year labels. The intermittent text collision the owner reported was not visible in that frame. Shared drawing now selects a collision-free subset of measured, scaled labels and centers them on the plot and hit-test coordinates. Abbreviated month ticks use a separate localized year caption for one or two years. Longer Total Balance ranges retain measured month/year ticks. All values remain selectable. |

### Focused Samsung retest of the corrected candidate

Use the full fictional E3 fixture in CashContour Dev at `http://127.0.0.1:8089`.
Keep the Samsung connected over USB and to the approved Tailscale network.
During baseline capture, Android closed the existing development client once
after a display-setting change. Reopening CashContour Dev restored the session.

1. In **Insights → Spending habits**, choose **Fictional household and community maintenance**. Check single-line ellipsis when needed at normal text and a two-line maximum at 130%. Confirm the chevron stays visible. Repeat with **Art** and the archived **Fictional Wide Warehouse Workshop** example. Open the picker to see each full name and verify Archived remains visible on the closed selector.
2. With Household selected, use 3, 6, and 12 completed months. Check that each visible tick is centered below its bar, letters stay separated, and December 2025 and December 2026 are distinguishable at 12 months. Repeat in Light and Dark at normal and 130% text.
3. Use **Chart values** to inspect December 2025, June 2026, and December 2026. Confirm the full month and year, the outlined current-month bar, and the dashed typical reference. Search for a month and select it while the keyboard is open. Swipe vertically through the chart and open an inspected month's Transactions. Back should restore the inspected month.
4. Select **Fictional new pantry** and the archived Warehouse example to check two completed months and current-only history respectively. Select **Art** for an eligible zero-spending series. Check Cash flow marker shapes and Dashboard Total Balance for centered, readable ticks.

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

Use the connected Samsung with **CashContour Dev** and the fictional E3
review account. The figures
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

### Correction candidate checks

- 359 web and server tests and 128 native tests passed. New coverage checks
  measured tick widths, gaps and clipping bounds, bar and touch alignment,
  every selectable point in the 13-point chart, and localized year context
  for short and long ranges. Cash flow tests cover the link between visible
  ticks and completed markers while preserving isolated, incomplete, and
  selected markers.
- The guarded Phase E and Phase D PostgreSQL suites passed on a separate
  disposable upgrade-stage database, including verified TLS, untrusted CA
  rejection and hostname mismatch. The fictional owner database passed its
  guarded fresh migration and was reseeded after a host restart.
- Root and native lint and typechecks, the production-format web build, and
  Android and iOS JavaScript exports passed.
- General review and the test auditor completed their re-reviews. Mobile UX
  identified bottom currency-tick clearance, calendar consistency with the
  full inspection label, and excessive year captions in long Dashboard
  histories. The fixes were re-reviewed in source. The test auditor's
  localized long-range case is covered.
- Samsung developer evidence includes paired baseline and corrected captures,
  plus 3-, 6-, and 12-month charts in Dark at 100% and Light at 130%.
  The Household outline measured about 48 dp at normal text and 64 dp
  at 130%. In Dark at 320 dp and 130%, the 12-month chart shows separated
  and centered ticks across December 2025 and December 2026. All 13 full
  month-and-year options were visible while scrolling Chart values. December
  2025, June 2026, and December 2026 were inspected by selecting search results
  with the keyboard open. The short, long, and archived wide category names
  were exercised, including the zero-spending, limited, and current-only
  charts. Dashboard Total Balance and cumulative daily labels rendered
  without collisions or clipping. Samsung taps in Cash flow selected December
  2025, June, September, and December 2026. Completed markers align with
  displayed ticks, with the original selected and incomplete marker styling.
  Mobile UX reviewed the rendered evidence and observed that the first Cash
  flow spending diamond can touch the €1k vertical-scale label on this fixture.
  That existing marker spacing remains open. The corrected candidate still
  awaits the focused physical owner retest.

### E3-V01 · Private browser sign-in

The fixture's pinned database trust chain was verified for localhost and
127.0.0.1 and is valid through **January 11, 2027 at 18:40 UTC**. The private
tailnet endpoint and CashContour Dev support the focused Samsung retest.
Developer web comparisons for the original candidate used an expiring session
scoped to this fictional fixture. Interactive browser sign-in still requires
the previously approved development Google **Web application** OAuth client
JSON with its original client ID and secret, the private redirect
`https://goneaway.tail636dae.ts.net/api/auth/callback/google`, and the approved
test account authorized on that OAuth consent screen. Supply the JSON through
an approved local credential location and share only its path. Restore and
verify the interactive browser flow before final Phase E integration review.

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
