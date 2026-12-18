# Phase E1 verification for independent review

E1 is the authenticated Insights read foundation. It adds a shared server
reader, a mobile GET route and typed account API and session reads. The
native Insights workspace remains the existing web handoff. The owner’s
approved future UI decisions E-D01 and E-D02 are recorded in the
[Mobile Design Specification](MOBILE_DESIGN_SPEC.md#9-insights--historical-analysis).
[API contract](MOBILE_AUTH_API.md#phase-e1-insights) · [Phase E plan](MOBILE_PHASE_E_INSIGHTS_PLAN.md)

## Guarded PostgreSQL and parity

On a fresh, disposable PostgreSQL 17 fixture bound to loopback with verified
TLS, committed schema replay, wrong-host and untrusted-CA rejection, E1 and
the Phase D regression suite passed. Commands ran against the disposable
fixture as `npm run test:postgres-fixture -- migrate fresh`,
`npm run test:postgres-fixture -- phase-e fresh`, and
`npm run test:postgres-fixture -- phase-d fresh`. The fixture teardown removed
the E1 container, network and temporary credentials.

The E1 case compares all seven results to the former web page’s independent
Prisma reads and builder wiring using identical fictional accounts and the
same `2026-12-15` reference date in `Europe/Chisinau`. It also compares the
actual API response to the shared web reader and parses that response with
the native client. Assertions include:

- Account activity predating the projection, category creation before account
  tracking, a category creation timestamp that crosses the local month
  boundary, valid later zero months, archived and partial-history categories,
  an incomplete current month and a future date excluded from actuals.
- All seven analyses for representative and high-volume accounts, plus
  thin-history, no category spending, unavailable metrics, an independently
  selected historical Drivers pair and a negative sub-cent change.
- Missing bearer, revoked bearer, incomplete setup, unsupported query fields,
  malformed requests, and equivalent no-selection responses for nonexistent,
  foreign-owned and wrong-type category IDs. Responses use private no-store.
- The full-row precision branch forced with a lower cutoff in an isolated
  test statement. The projection retained all expected original amounts as
  decimal strings.

## Local read measurements

| Fictional account | Eligible actuals | Legacy read and builders, one sample | Mobile GET and JSON p50 | Mobile GET and JSON p95/max | Response |
| --- | ---: | ---: | ---: | ---: | ---: |
| Representative | 636 | 63.1 ms | 12.3 ms | 13.8 ms | 6,494 bytes |
| High volume, 48 expense categories | 120,000 | 512.1 ms | 107.0 ms | 121.2 ms | 43,848 bytes |

The GET times are from 12 warm in-process handler calls through the real
scoped executor, including auth, query, calculation and response body read.
The legacy column is a separate single observation and excludes API auth and
JSON serialization. The times describe the local Docker fixture. They do
not include a device round trip or hosted database/network latency.

The statement groups all eligible inputs without a row cap when the total
magnitude fits the existing 20-significant-digit Decimal arithmetic. At or
above that threshold it retains legacy rowwise input in the same statement
snapshot. Legacy rowwise rounding at extreme totals is order-sensitive.
Exact cent parity in that extreme range was not measured. An executor
timeout returns the existing unavailable response with no partial result.

## Automated checks

- `npm test` passed 359 web and server regression tests. The native Node test
  suite passed 106 tests, including the Insights decoder and invalidation cases.
- Web lint, typecheck and the production-format `npm run check` build passed.
  The build runner needed local Windows junction permission for Turbopack’s
  Prisma link. Native lint, typecheck and local Android and iOS JavaScript
  exports passed.
- Recorded transaction recovery revalidates the web Insights route without
  changing the confirmed receipt result if revalidation fails. Closed receipts
  preserve both the native Insights cache and the existing web view behavior.

## Review notes

- Money integrity confirmed the distinct account and category eligibility
  rules, and identified the existing extreme-precision boundary of grouping.
  The read falls back to the full ungrouped input above that boundary.
- General review identified a rounded negative-zero contribution on the
  proposed wire contract. The serializer now preserves canonical unsigned
  zero; a focused case also checks a large percentage and its original sign.
- Data isolation found no actionable auth or cross-account issue. The route
  uses the existing verified owner context, setup checks and bounded read.
- Test audit identified a missing eligible month in the partial-history
  fixture and a gap in native full-history decoding. The fixture now checks
  a real annual category with partial history and decodes the API response.

The next review gate is independent assessment of this read foundation.
Physical native chart and gesture evidence belongs to the later UI work.
