# Phase E4 Changes verification and owner checklist

**Status** · Owner accepted E4 and consolidated Phase E. The development
baseline was `6b5b1e4fb45b65dc7dc7af2bdcfbba351b67c404` on `mobile-dev`.
The working tree was clean. GitHub independently confirmed the exact branch
tip before implementation. The accepted E3 implementation remains
`dd07b9f954deef8b3b3ecf7cd6db7899874c361a`.

The reviewed E4 implementation is
`9c096feefc6aabea35eb5fec0b555b92b21b94d0`. The verification packet is a
documentation follow-up on the same branch.

## What changed

- Insights opens Cash flow and now renders all seven analyses in three native
  sections. Drivers keeps its own 1/3/6 comparison with a historical pair
  picker for one-month comparisons. Unusual months shares the 3/6/12 period
  and sends each finding's canonical filters to Transactions. Year-over-year
  shows two fixed trailing years, signed results, and scoped category changes.
- The native screen uses the existing seven-analysis DTO, authenticated
  reader and account cache. Values are gated by each card's controlling
  selections and by the account clock. Period and category choices don't
  alter Drivers or annual values. The native cache refreshes after changed
  planned actuals and their recorded recovery. Older pending undo receipts
  without an origin-derived effect remain conservative.
- Shared chart geometry reserves space for the complete selected marker,
  including the diamond's mitered outline. Endpoints, labels, inspection
  and touch coordinates use the same centers.

The implementation is in the native Insights workspace, the Changes cards
and their presentation helpers, the shared financial chart and geometry,
the existing mobile transport and planning recovery, and targeted native
regressions. The [E4 review seed](../tests/postgres/phase-e4-owner-review.sql)
supplies the fictional review data. See the [product spec](PRODUCT_SPEC.md#insights)
and [design specification](MOBILE_DESIGN_SPEC.md#9-insights--historical-analysis).

## Automated and isolated PostgreSQL evidence

| Check | Result |
| --- | --- |
| `npm run test` | 359 passed. Existing Decimal calculations, eligibility, web URL behavior, mobile authentication and validation contracts. |
| `node --import tsx --test mobile/tests/*.test.cjs` | 148 passed. Includes historical pair encoding and normalization, cancelled comparison reads, precise display, zero-centered geometry, all finding filters and planning receipt invalidation, including setup loss. |
| Web and mobile `npm run lint` and `npm run typecheck` | Passed. |
| `npm run build` | Production-format web build passed with environment variables for the isolated private fixture. |
| `npm run test:postgres-fixture -- migrate fresh` | Passed on a disposable PostgreSQL 17 fixture with a pinned CA and verified loopback hostname. Committed migrations were replayed only inside that fixture. |
| `npm run test:postgres-fixture -- phase-e fresh` | Passed parity of all seven legacy web analyses and mobile transport, owned category scope, setup and bearer failures, bounded reads, and wrong-host/untrusted-CA rejection. |
| `npm run test:postgres-fixture -- phase-d fresh` | Passed planning lifecycle, cross-client revision, exact actuals and durable recovery regressions in the isolated fixture. |
| `node ./node_modules/expo/bin/cli export -p all --no-bytecode` from `mobile/` | Android and iOS JavaScript bundled successfully. |

The regression fixture used the already-installed PostgreSQL 17 image pinned
at `sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7`.
It was distinct from the private owner fixture and restricted to numeric
loopback. Its labeled resources were removed after the checks. The unchanged
older Android routes were exercised through existing contract and PostgreSQL
regressions. The production Android APK remained installed separately.

## Private review fixture and parity

Use the [private web workspace](https://goneaway.tail636dae.ts.net/insights)
and CashContour Dev on the Samsung A14 5G (SM-A146P). Metro port 8087 is
development mode. Port 8089 is optimized with `--no-dev --minify` and
`EXPO_NO_METRO_LAZY=1`. The Android observations in this packet use 8089, USB
reverse for the Metro connection, and private tailnet HTTPS for API requests.
The installed Dev package was `com.cashcontour.dev`, version 0.1.0, version code 1.
The host launcher uses the existing OAuth configuration and CA pin. E3-V01
and E3-V02 remain closed. The authenticated web and native sessions used this
fictional account without a bypass.

The live private database verified the pinned CA and loopback IP. Its leaf
expires **March 28, 2027 at 14:20 UTC** and its CA expires **March 29, 2027
at 14:20 UTC**. The private HTTPS certificate is separate, with the
[recorded expiry](MOBILE_PHASE_E3_VERIFICATION.md#e3-v01--private-browser-sign-in--closed)
on February 22, 2027. The private launcher reads the existing credentials
outside the repository. Their effective access is limited to the workstation
operator and privileged local accounts. The private HTTPS endpoint returned
HTTP 200 with successful TLS verification.

The E4 launcher uses the same guarded container identity, system identifier,
CA and Google-linked fictional account as E3. The seed checks the database,
account subject and seeded row provenance before replacing transactions and
rejects references from either planned occurrence table. Use
`review-shell.ps1 -Mode scenario -Scenario full|thin|six|annual-thin|steady|empty`
from the E4 evidence directory on the review host. Restore `full` after
checking alternate scenarios.

Use December 29, 2026, Europe/Chisinau, EUR and 12 completed months for these
comparisons. Dates shift with the account calendar if the fixture is reseeded
in a later month.

| Analysis | Authenticated web values and expected native result |
| --- | --- |
| Monthly result | +€1,200.00 median, 10 positive, 1 negative, 1 break-even. December 2026 is incomplete. |
| Income and spending consistency | €3,000.00 median income and €1,800.00 median expenses. Observed ranges €1,800.00–€8,000.00 and €1,800.00–€6,800.00. |
| Spending composition | €26,612.31 total. Archived transportation is €7,050.00 and 26.5%. |
| Category Spending Trends | Archived transportation shows €600.00 typical, €0.00 current and €600.00 below typical. November has €450.00. |
| Drivers of change | November versus October has €1,800.00 in each month, with +€150.00 Housing and −€150.00 archived Transportation, both with unavailable contributions. September versus August is −€12.29 with Pantry −€12.30/+100.1% and Small purchases +€0.01/−0.1%. At three months Small purchases changes by +0.0033333333333333333333 EUR, which native retains in the exact display. |
| Unusual months | Archived Transportation in November is €450.00 versus €600.00. June shows €6,800.00 total spending versus €1,800.00, −€3,800.00 result versus +€1,200.00, and €6,200.00 Housing versus €1,200.00. February contains an income and a result finding. |
| Year-over-year patterns | December 2024–November 2025 versus December 2025–November 2026. Income €24,200.00 → €39,800.00, expenses €123,474,224.01 → €26,612.31, result −€123,450,024.01 → +€13,187.69. Seasonal pantry is partial history with an unavailable percentage. |

The native Drivers amount display deliberately retains serialized precision.
The web rounds currency labels at its conventional display precision. The
annual percentages share authoritative Decimal strings. At a rounding tie
such as 1.15%, the legacy web formatter may render +1.1% while native renders
+1.2% using exact decimal half-up rounding. That boundary was reproduced
independently of the full December fixture.

On the Samsung, the full fixture matched the browser on the Monthly result
median, consistency medians, composition total, archived trend, Drivers
pair and ranges, Unusual findings and annual comparison. Searching for
September kept both matching pairs above the keyboard. Switching from one
month to six and back restored September. The archived November finding
opened Expense transactions for the archived transportation category
and exposed its €450.00 transaction. Android Back returned to that finding.
The annual card retained both ranges and showed the one-sided archived
utility and the partial-history seasonal pantry.

The private Brave session showed fallback typography and missing logo
images. The financial content, forms and drill links rendered in that session.

The Samsung also rendered the six-month no-findings state, the three-month
insufficient-history state, the 23-month annual cutoff, the available steady
annual totals with zero category changes and the fully empty history. The
private fixture was reseeded to `full` after these checks.

The physical and private browser runs reused working OAuth sessions. Their
data was read over the private authenticated paths. Recent OAuth sign-out
and sign-in are covered by the accepted E3 checks.

## E3-R03 measurement

At 1080 × 2408 physical pixels, 450 dpi and 100% font scaling, the original
E3 12-month chart shows the first diamond at the right edge of the `€1k`
glyphs. Comparing screenshots of the same E3 data, the horizontal bounds
overlapped by 3 pixels before E4. After the change, there was a 25-pixel
gap for the ordinary first diamond and a 20-pixel gap for the larger
selected first diamond, approximately 7 dp at this density. The selected
December 2025 point still reported €2,200.00 income and €1,050.00 spending.
The incomplete right endpoint retains the hollow diamond and dashed segment.
The 13 selectable months retain measured labels and both year captions.

The matched archived selector retained its full accessibility label and
visible archive state. The Category Spending Trends chart retained its
incomplete bar, measured labels and year captions. The Dashboard ledger
showed negative values during the shared-geometry regression check.

At 320 dp and 130% text, the Light review verified stacked money rows and the
full-amount sheet for the exact Drivers figure. In Dark at the same width and
scale, both endpoint selections retained year captions and the incomplete
actual treatment. The original theme, density and text scale were restored.

The [Samsung screenshot archive](<C:/Users/gonea/.codex/visualizations/2026/12/29/01a2c23e-8bd2-7b40-ac57-2d57f753f8b7/CashContour-E4-Samsung.zip>)
contains the review captures. The guarded launcher and scenario scripts are
in the same directory on the review host. The private browser captures were
recorded in the browser verification activity.

The archive includes `samsung-before-clearance.png` and
`samsung-after-clearance-selected.png` for the focused comparison and
`samsung-e4-annual-expense-final.png` for the rendered positive minimum bar.

## Development responsiveness

The optimized Windows Metro server bundled the Android entry in 6.8 seconds
on the first E4 reload after a cache clear. Android reported 1.3 seconds to
open the launcher Activity during that reload. Neither time measures
Insights data readiness. On the full fictional fixture, tap-to-verified
UI-dump observations were 7.4 seconds for opening Insights from Dashboard
including the input lookup, 4.2 seconds for opening Changes, and 3.9 seconds
for switching the Drivers window. These are conservative ADB bounds that
include capture and UI-idle delays. The separate 636-transaction local
PostgreSQL route measured 34.1 ms warm median and 44.4 ms p95 over 12 calls
including response serialization. The private tailnet and USB Metro
measurements are development observations.

Android reported 158 ms for a hot foreground return. December 2025
remained selected at the same captured screen bounds after the return.

## Independent review

| Reviewer | Findings and disposition |
| --- | --- |
| General | Re-reviewed the final selector and scroll code, planning recovery, chart revisions and fixture guards. No concrete regressions. |
| Money Integrity | The E4 seed initially collided with existing E3 names. Unique labels and guarded reseeding resolved it. Confirmed exact Drivers averages, comparison keys, annual rounding boundary and revision-pinned recovery. |
| Data Isolation | Confirmed bearer and owned data scope. The seed now rejects linked-plan references before refreshing fictional rows. Planning recovery now carries the undo effect through SecureStore and setup loss while dropping the replay payload on setup loss. |
| Test Auditor | Added historical-pair transport assertions and coverage for saved, recorded and closed planning outcomes, legacy undo markers, SecureStore and setup loss. Drill-down restoration uses physical evidence. |
| Mobile UX | Reviewed marker clearance, keyboard search, the archived trend, Transactions and Back, annual ranges, and the 320 dp Light exact-amount sheet. Numeric option labels now distinguish comparison and shared periods. The zero line has its own layout space. Positive annual income and expense bars keep a 1 dp minimum, verified with €26,612.31 against €123,474,224.01. |

## Focused owner checklist

On the review host, start the private web service and the optimized Metro
mode with the existing launcher. If needed, restore the USB forward and
select the existing Dev client with the following commands.

```powershell
adb reverse tcp:8089 tcp:8089
adb shell am start -a android.intent.action.VIEW -d 'cashcontour-dev://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8089' -p com.cashcontour.dev
```

1. On CashContour Dev at port 8089, select 12 completed months and compare
   the seven cards with the [matching signed-in web view](https://goneaway.tail636dae.ts.net/insights?period=12&categoryId=phase-e4-transport&changeWindow=1).
   Inspect Cash flow's first and last points by tap, drag and Chart values.
2. Select the archived transportation category in Spending composition.
   Verify that only Category Spending Trends changes and scrolls into view.
   Open its history, drill into November, and return using Android Back.
3. Use Drivers windows 1, 3 and 6. At 1, select September in the searchable
   picker. Switch to 6 and back to 1. September and the signed prior/recent
   differences should return. Switch among all three shared periods and
   confirm neither comparison range changes.
4. Open an unusual November archived-category finding, a June total-expense
   or result finding, and a February income finding. Verify the exact
   filters and Back restoration. At three completed months, expect
   insufficient history. With the `six` or `steady` scenario at six months,
   expect no findings.
5. In `annual-thin`, expect 23 of 24 months and no annual totals. In
   `full`, check both ranges, negative and positive results, archived and
   partial category history, one-sided spending and unavailable percentages.
   In `steady`, annual summaries remain visible without category changes.
6. Repeat representative interactions in Light and Dark at normal and
   130% text, including a narrow 320 dp layout, the historical pair keyboard,
   long categories, full-amount inspection and Android Back. Exercise
   foreground refresh and pull-to-refresh, then restore the full fixture.

## Integration and release boundaries

Use the authenticated web and Android evidence for the development milestone
only. Retain the [E1 extreme-precision boundary](MOBILE_PHASE_E1_VERIFICATION.md)
for exact-cent parity against legacy row-order arithmetic above the full-row
fallback threshold. Also retain the [Phase D observations](MOBILE_PHASE_D_ACCEPTANCE.md#findings-and-outstanding-observations).
Physical TalkBack, VoiceOver, signed physical iOS, signed-release
performance, dependency advisory review and fresh EAS archive inspection
remain separate from the Phase E owner acceptance recorded below.

The fixture and native regression suite cover expired and revoked sessions,
setup loss, account-local date transitions, stale reads and recovery. The
physical review reused the accepted Google sessions and exercised the
foreground return. Deliberate network interruption and live midnight
rollover remain device checklist items.

The connected Vercel project was inspected read-only. Its custom Ignored
Build Step returns 0 exactly for `mobile-dev` and 1 for other branches.
The private services and the separate installed CashContour Dev app are
the targets for this review.

## Formal owner acceptance

The owner formally accepted Phase E4 and the consolidated Phase E Insights
milestone on `mobile-dev` at `fdfea859d45af5afcbb4ed8b619c0aea78c5738b`.
All six focused owner verification checks passed. The owner approved closure
of E3-R03 and accepted the financial presentation, including the documented
percentage-rounding difference and E1 extreme-precision limitation. E3-V01
and E3-V02 remain closed. Existing observations and platform and release
verification gates carry forward, including deliberate network interruption
and live midnight rollover on the physical device where still unobserved.

The owner authorized Phase F Settings, CSV import/export and usability as a
development milestone. Production release remains unauthorized.
