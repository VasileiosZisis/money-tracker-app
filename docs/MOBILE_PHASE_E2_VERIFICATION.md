# Phase E2 Cash flow review

The owner accepted the E1 data foundation at
`57e72cf75879904df677a5cefd2dd57adc20ac7f`. This E2 candidate is for independent
review and Samsung owner testing. [Phase E plan](MOBILE_PHASE_E_INSIGHTS_PLAN.md) ·
[Insights API](MOBILE_AUTH_API.md#phase-e1-insights)

## What to review

Native Insights opens to Cash flow. The shared selector requests 3, 6 or 12
completed months and defaults to 6. The card reports requested and available
coverage separately. A short tracked history can have a median with a
limited-history message. Before the first completed tracked month, the
median is unavailable. A tracked break-even month shows its real zero.

The solid lines show completed income and spending. Circles and diamonds
identify the two series. A dashed end segment and hollow markers show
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
The dedicated review database uses a pinned fixture CA, with its leaf valid
until December 20, 2026 at 20:51 UTC.

## Verification boundaries

E2 uses E1’s server-calculated DTO. The app converts values to numbers only
to place chart marks. The precise strings remain authoritative in the
summary, chart values picker and inspection panel. The E1 limit still
applies. At extreme aggregate magnitudes, the server reads the full
ungrouped input, with exact-cent parity against legacy row-order arithmetic
still unmeasured. An executor timeout produces a retryable failure.

Owner approval is pending. The [open Phase D observations and platform
and release gates](MOBILE_PHASE_D_ACCEPTANCE.md#findings-and-outstanding-observations)
remain in effect. Signed physical iOS, TalkBack and VoiceOver, optimized
signed-release performance, advisory and EAS review remain separate checks.
Production release requires separate owner authorization.
