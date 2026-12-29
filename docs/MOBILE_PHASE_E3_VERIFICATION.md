# Phase E3 Spending habits verification

The owner accepted the Android E2 development milestone at
`f615d6d50ca321fcabfc15eb5b52aebd564722fa` and authorized E3. This candidate
adds Income and spending consistency, Spending composition, and Category
Spending Trends to the authenticated native Insights workspace. The original
E3 candidate passed independent review and the owner completed the Samsung
review. The owner formally accepted the corrected Phase E3 candidate at
`dd07b9f954deef8b3b3ecf7cd6db7899874c361a`. This record closes the private
authentication findings and preserves the remaining verification limits.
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

The owner requested two visual corrections. The focused retest procedure
below records how to exercise the corrected candidate.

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
  **E3-R03 remains open for correction during E4.**

### E3-V01 · Private browser sign-in · Closed

The owner added the review Google account as a test user and created a new
secret on the approved Web application client in `cashcontour-development`.
The private review launcher now reads that credential instead of the
placeholder Google rejected. Its local runtime copy is outside the Git
checkout, with access limited to the workstation operator and privileged system
accounts. With owner approval, inheritance was removed from the exact
downloaded file and explicit access was retained for the workstation operator
and Windows SYSTEM. Ownership and file contents were preserved. Both copies
are outside Git, their file hashes match, and the launcher still reaches
Google with the secured client. The owner approved formal closure.

The owner confirmed normal Google sign-in at the
[private review site](https://goneaway.tail636dae.ts.net), fictional Dashboard
data, authenticated Insights, sign-out, and successful sign-in again. A new
launch of the private Next.js service read the installed credential and reached
the Google account chooser with PKCE and the exact callback
`https://goneaway.tail636dae.ts.net/api/auth/callback/google`. With a clean
session, Dashboard and Insights redirected to login and the mobile account
endpoint returned HTTP 401 without a bearer credential. A read-only fixture
check found the expected single Google-linked fictional account and only
fictional E3 transactions. All runtime changes were limited to the private
review service. Production authentication, deployment, and database
configuration were unchanged.

Tailnet-only HTTPS passed trust and hostname checks. Its certificate expires
**February 22, 2027 at 16:54 UTC**. With owner approval, the fixture CA and
server certificate were replaced and PostgreSQL was reloaded in place.
The new CA expires **March 29, 2027 at 14:20 UTC** and the server certificate
expires **March 28, 2027 at 14:20 UTC**. The new CA pin validated fresh
connections for `localhost` and `127.0.0.1`. The previous CA and an incorrect
hostname were rejected. The container, fixture identity, row counts, and
transaction checksum remained intact. The private web launcher restarted
successfully. The owner then confirmed normal browser Google sign-in and
authenticated fictional Insights under the new database certificates.

#### Renew the review database certificates

1. With owner authorization, identify the running isolated PostgreSQL
   container and its guarded fixture directory. Keep the container running
   because its database is on a temporary filesystem. Schedule a brief pause
   for review clients while switching the trust pin.
2. In that private directory, stage a new CA and a new server certificate and
   key using the
   [fixture certificate procedure](MOBILE_POSTGRES_VERIFICATION.md#provisioning-after-approval).
   Include both `DNS:localhost` and `IP:127.0.0.1` in the server certificate
   SANs. Verify the chain, names, certificate dates, and key match before
   installation. Keep the CA key on the host. Retain the old certificate
   files and manifest privately for rollback before they expire.
3. Replace the server files in the host's fixture mount so future
   provisioning uses the new pair. Install both files into the running
   container's `/run/cc-fixture` with PostgreSQL ownership and key mode
   `0600`. Reload PostgreSQL with `SELECT pg_reload_conf();` and verify that
   new connections present the replacement leaf. PostgreSQL reads its TLS
   files on reload. [PostgreSQL 17 SSL documentation](https://www.postgresql.org/docs/17/ssl-tcp.html)
4. Replace the host fixture CA and update only `caSha256` in its manifest
   with the SHA-256 hash of the new CA file. Preserve the fixture marker,
   database identity, and `verify-full` settings. Start a fresh private web
   process so its database pool and Node trust configuration load the new CA.
   Verify new PostgreSQL connections for both names, rejection of an untrusted
   CA or wrong name, the fictional account, and the private web and mobile
   reads before resuming the review.

### E3-V02 · Optimized development authentication · Closed

Fresh Google sign-in failed before account selection in the optimized
CashContour Dev Metro session on port `8089`. The fixture issued challenges,
and those attempts did not reach token exchange. On the same Samsung and
installed APK, the existing development Metro session on port `8087` reached
the chooser and the owner completed sign-in. The fixture confirmed revocation
of the old session, consumption of the Google challenge, and issuance of a
new active session for the fictional account.

Both Android Metro manifests advertised the same private API origin, native
Google client, and Hermes engine. Port `8087` uses a development bundle.
Port `8089` uses `--no-dev --minify`. After restoring the USB forward and
restarting Metro with its original settings, the optimized app reproduced
`native-unavailable` at the deferred Google module load. Disabling Metro lazy
bundling alone made that same optimized build and APK reach the Google
chooser. This isolates the failure to loading the deferred Google module
with optimized lazy bundling in the private Dev client.

The private `metro-fresh` launcher now sets `EXPO_NO_METRO_LAZY=1` for port
`8089`. It retains `--no-dev --minify`, the existing APK and Hermes, and the
same authentication configuration. Restarting the launcher without an
ambient override reproduced those settings. Temporary diagnostic code was
removed. The owner completed fresh sign-in on `8089` and saw the fictional
Dashboard after the database certificate renewal. The fixture recorded
revocation of the previous mobile session, consumption of the Google
challenge, and issuance of one fresh active session. The owner repeated the
exercise on `8087` with the renewed certificates and confirmed Dashboard and
Insights. The fixture again recorded revocation, a consumed Google challenge,
and a newly issued session. The owner approved formal closure for the private
review launcher.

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
