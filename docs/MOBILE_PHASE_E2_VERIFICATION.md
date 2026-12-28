# Phase E2 Cash flow review

The owner accepted the E1 data foundation at
`57e72cf75879904df677a5cefd2dd57adc20ac7f`. This document records the E2 Android
development milestone. [Phase E plan](MOBILE_PHASE_E_INSIGHTS_PLAN.md) ·
[Insights API](MOBILE_AUTH_API.md#phase-e1-insights)

The original E2 candidate `3f78f1e775720756837ad6bfb4a1f4010d9b37c5`
passed independent implementation review. The owner reported a blocked search
flow in the Chart values picker on Samsung. The corrected candidate
`f615d6d50ca321fcabfc15eb5b52aebd564722fa` passed independent review and the
owner confirmed that all six focused physical Samsung retests passed.
The owner formally accepted E2 at that commit on `mobile-dev` as an Android
development milestone. E2-R01 and E2-R02 are closed.

## What to review

Native Insights opens to Cash flow. The shared selector requests 3, 6 or 12
completed months and defaults to 6. The card reports requested and available
coverage separately. A short tracked history can have a median with a
limited-history message. Before the first completed tracked month, the
median is unavailable. A tracked break-even month shows its real zero.

The solid lines show completed income and spending. Filled circles and
diamonds identify the two series. A dashed end segment and hollow markers show
incomplete current actuals. Tap the plot or open the month selector below
it to read exact income, spending and signed net. The initial incomplete
month, or a month explicitly chosen later, stays selected while eligible.
Changing to a period that excludes it selects the latest available month.
The Transactions link clears prior type and classification filters for
the inspected month. Native selections stay in place on return.

The Spending habits and Changes sections identify their browser links.
Each link carries the shared period and opens the corresponding web section.
With a signed-out browser, sign in once and reopen the handoff from CashContour
Dev. Existing web sign-in returns to Dashboard.

## Focused Samsung owner checklist

Use the connected Samsung, the approved private tailnet and **CashContour
Dev**. Open the optimized bundle at `http://127.0.0.1:8095`. Use the same
private review Google account. The dedicated E2 fixture contains fictional
transactions. Open [private web Insights](https://goneaway.tail636dae.ts.net/insights)
for comparison. The table below applies to the fixture seeded in December 2026.

| Period | Available completed history | Typical result | Break-even gap | Positive / negative / break-even |
| --- | --- | ---: | ---: | ---: |
| 3 | September–November 2026 | −€48.90 | €48.90 | 0 / 3 / 0 |
| 6 | June–November 2026 | −€24.58 | €24.58 | 1 / 4 / 1 |
| 12 | December 2025–November 2026 | −€24.58 | €24.58 | 3 / 7 / 2 |

1. Open **Insights** in Light mode. Confirm 6 is selected and December 2026
   is inspected as incomplete. Expect income €875.34, spending €654.12 and
   net +€221.22. The typical result stays −€24.58 when you inspect another month.
2. Select November in the chart values picker. Expect €1,165.20 income,
   €1,214.10 spending and −€48.90 net. Switch to 3, 6 and 12. November
   remains selected. At 12, inspect December 2025 and then switch to 3.
   The inspection should return to December 2026. Compare the median and
   counts to the table and web.
3. Use 12 to check that the chart stays readable and vertical scrolling works
   over it. Tap across the plot and open the month picker. You should be able
   to reach 13 months, including the incomplete current month. July 2026 is
   an eligible zero-activity month with all three values €0.00. May 2026 is
   a break-even month with €1,300.00 in each series.
4. With November inspected, choose **View transactions for this month**.
   Verify November 2026 is shown with type **All** and no category or
   subcategory filter. The two fictional entries should match the panel.
   Press Android Back and confirm the same 12-month period and November
   selection. Check both browser handoffs while signed in.
5. In **Settings → Appearance**, repeat the chart and inspection checks in
   **Dark**. Increase the system font size under Android **Settings →
   Display → Font size and style**. With 12 selected, check that the
   controls, chart values, and Transactions link remain readable and reachable.
   Restore your usual size and appearance afterward.
6. Select 6 and inspect December. With the review host, switch to the limited
   fixture scenario and pull to refresh. Expect 2 of 6 completed months, the
   same December inspection and a median of −€24.58 from October and November. Switch
   to current-only. The median is unavailable and December remains
   inspectable. In the empty scenario, no chart or fabricated zeros should
   appear. The host can restore the full scenario at the end.
7. Report any hesitation opening the picker, scrolling over the chart or
   returning from Transactions. Record owner observations separately from
   developer and automated evidence.

The review host can change scenario on the already-attested E2 fixture with
the private `review-shell.ps1 -Mode scenario -Scenario full|limited|current|empty`
helper. The [seed](../tests/postgres/phase-e2-owner-review.sql) date-shifts
only its fictional entries and rejects a database containing a different
account or unrecognized transaction. Review scenarios can be switched
without changing the Google account or mobile bundle.

## Automated and independent evidence

| Check | Result |
| --- | --- |
| Web and server regression suite | `npm test` passed 359 tests. |
| Native regression suite | `node --import tsx --test mobile/tests/*.test.cjs` passed 114 tests. |
| Guarded PostgreSQL 17 | Fresh migrations, Phase E and Phase D passed with verified TLS, untrusted-CA rejection, and wrong-host rejection. E1’s seven-analysis comparison still passes. E2 additionally checks the real mobile decoder and Cash flow adapter against the web result at 3, 6 and 12 months and on empty and only-current history. |
| Static and build checks | Web `npm run check` passed lint, typecheck and the production-format build. Mobile lint, typecheck and both local JavaScript exports passed. |
| Private web render | The authenticated fictional web workspace showed the expected median and month counts at all three periods. |

- General review found that the first displayed month was not retained across
  an account-local rollover. E2 now remembers the effective initial selection
  and retains it while eligible. Re-review found no further material issue.
- Money and data-isolation reviews reproduced an initial Insights read
  returning a pre-write snapshot after a recorded recovery. Insights now
  cancels the running read before write and foreground invalidation. The
  deferred-response test checks that the confirmed write refreshes the
  observed result and the delayed response is discarded. Re-review found
  no remaining financial or isolation issue.
- The test auditor identified a gap between the month-filter unit test and
  the actual return path. Developer verification on Samsung exercised the
  Transactions focus consumer with prior Income and category filters and
  Android Back to the retained November inspection.
- Mobile UX asked for shape cues on the dense completed chart. The final
  chart adds circle and diamond markers at the displayed ticks. The final
  Dark and Light screenshots show the shaped markers and dashed incomplete
  segment. Re-review found no remaining important UX issue.

## Developer verification on Samsung

The connected Samsung SM-A146P ran the optimized Metro bundle in
`com.cashcontour.dev`. Developer checks exercised all three period options,
preserved November across eligible periods and returned to the current
incomplete month when a shorter period removed December 2025. The 12-month
plot supported vertical scrolling, horizontal inspection and the chart
values picker. Android Back restored the inspected month and scroll context.
The screenshots show Dark at default text size, Light at 130%, and the
limited, current-only and empty states. The floating Tools button belongs to
the development client. The original theme, text scale and full dataset were
restored after capture.

The private web endpoint uses the approved tailnet-only Serve route.
The observed HTTPS certificate is valid until February 22, 2027 at 16:54 UTC.
The dedicated review database uses a pinned fixture CA. The leaf is valid
until December 20, 2026 at 20:51 UTC. The CA expires first, at 20:46 UTC the
same day, which sets the effective expiry for the review database.

## E2-R01 and E2-R02 corrections

| Finding | Resolution |
| --- | --- |
| E2-R01 · Chart markers | The legend and plot now share the filled circle and diamond symbols. Incomplete points use the hollow versions, dashed segments, and the existing explicit label. At a shared position, the smaller income circle is drawn over the larger spending diamond. The circle's surface-colored ring separates the two shapes without relying on hue. |
| E2-R02 · Searchable picker keyboard | The shared picker enables Android keyboard avoidance and sizes the sheet to the available viewport. The search field is anchored outside the scrolling result list, so filtering keeps the field focused and in place. Result taps work with the keyboard open. Close and Back follow the existing modal focus-return path. |

The owner reported that filtering worked while the search text and results
slipped behind the keyboard. Developer reproduction on the baseline found
the IME began at pixel 1400. Filtering to `May` moved the focused field to
pixel 1920 and the result to pixel 2065. In a separate diagnostic build,
enabling Android avoidance alone brought both above the keyboard but the
sheet header still moved down 592 pixels as the list shrank. The baseline
had two contributing layout problems. Its Android keyboard avoidance was
off for the shared picker, and the bottom-anchored sheet was content-sized
with Search inside the list header. The correction separates the viewport,
the search field, and the scrollable results.

### Focused owner retest

Open CashContour Dev at `http://127.0.0.1:8095` on the Samsung. Use the existing
fictional review account over the approved private tailnet.

1. In Insights, choose **12**, scroll to the current inspection, and open
   **Chart values**. Scroll from December 2025 to the incomplete December
   2026. All 13 months should be reachable.
2. Tap **Search** and type `May`. The caret, entered text and the full May
   result should stay visible above the Samsung keyboard. Clear it and try
   `Nov`, `qzxqzx` for no results, and `Decem` for two results. Try
   `2026` and scroll the results while keeping the keyboard open.
3. Type `May` again and tap **May 2026** with the keyboard open. The sheet
   should close and show income and spending of €1,300.00 each and net €0.00.
   The circle and diamond should both be visible at May. December's hollow
   markers and dashed lines should still identify its incomplete actuals.
4. Reopen, type a query, and press Android Back once to hide the keyboard
   while keeping the sheet and query. Press Back again to close, then reopen
   and confirm the search is empty. Also try closing with **X** while typing.
5. Repeat the keyboard check in Light and Dark at normal and 130% system text.
   In Transactions, search for **Fictional household**, then **Fictional
   utilities** in its subcategory picker. Try searching a different month
   in the Dashboard month picker. Restore the original text size and theme
   after testing.

### Correction verification

- The web and server suite passed 359 tests. The native suite passed 117,
  including search cardinality, ordered months, classification search and
  completed/incomplete marker geometry. Web lint, typecheck and the
  production-format build passed. Native lint, typecheck and final Android
  and iOS JavaScript exports passed.
- Guarded PostgreSQL migrations, Phase E and Phase D passed at the
  `upgrade` stage on the pinned local cluster. The run used a separate
  disposable database that was dropped afterward. The owner database stayed
  active. TLS checks rejected an untrusted CA and a wrong host. The private
  web render still matched all three Cash flow periods.
- General review found no blocking defect. The test auditor confirmed unit
  coverage of the filtering and marker rules and identified device evidence
  as the check for the shared picker layout and focus. Data isolation
  review found and rechecked a guard on the fixture reseed that preserves
  existing subcategories after an expense has been reclassified.
- Mobile UX verified the keyboard captures at normal and 130% text, and
  identified low contrast between directly overlapping completed fills.
  The new surface-colored ring separates the marks. General and Mobile UX
  source re-review found no remaining issue.

The corrected shared picker passed developer-driven Samsung checks in
Light and Dark at 100% and 130% system text. All 13 months were reachable.
The checks compared the search and heading bounds with the visible IME
during zero, one and multiple matches. They also exercised scrolling with
the keyboard open, selecting a visible result, inspection after selection,
keyboard-first Back, sheet dismissal, X and a clean query on reopening.
The Transactions category and subcategory pickers and Dashboard month picker
also accepted selections with the keyboard open. These are developer
results. The owner's separate acceptance covers the six confirmed focused
retests as a set. Individual observations beyond that confirmation have no
owner-pass designation.

The final Samsung captures include May's equal-value markers, December's
dashed incomplete actuals, and `May` with its exact result above the open
keyboard. Native screen-reader focus return remains part of the existing
physical TalkBack and VoiceOver gates.

## Verification boundaries

E2 uses E1’s server-calculated DTO. The app converts values to numbers only
to place chart marks. The precise strings remain authoritative in the
summary, chart values picker and inspection panel. The E1 limit still
applies. At extreme aggregate magnitudes, the server reads the full
ungrouped input, with exact-cent parity against legacy row-order arithmetic
still unmeasured. An executor timeout produces a retryable failure.

The [open Phase D observations and platform
and release gates](MOBILE_PHASE_D_ACCEPTANCE.md#findings-and-outstanding-observations)
remain in effect. Signed physical iOS, TalkBack and VoiceOver, optimized
signed-release performance, advisory and EAS review remain separate checks.
Production release requires separate owner authorization.
