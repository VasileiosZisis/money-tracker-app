# CashContour Native Feature Parity

**Status** — Phases A–F accepted at
`3011a01b7a04d957f7599f287355983f8acb9f9b`. All six focused Phase F owner
checks passed. The owner approved the initial work in the
[Release Readiness and Hardening plan](MOBILE_RELEASE_READINESS_PLAN.md).
The Android MVP and owner-only production
pilot completed on December 6, 2026. The owner approved the consolidated
[Native Mobile Design Specification](MOBILE_DESIGN_SPEC.md) on December 10, 2026.
After physical Android review of `d833ea0`, the owner approved the consolidated
Phase A design refinements on December 11, 2026. The owner subsequently
completed the second physical Android review of `c6920cb` with all 29
checklist items satisfactory and approved the nine final polishing corrections.
The final physical Android review of `b2a56f3` then recorded all eight
checklist items as satisfactory, with no additional visual or interaction
issues reported. The owner approved the conditional **View full amount**
accessibility fallback. The owner formally accepted Phase A at
`a015d644349548d662abda388a68285bff5923fb` and authorized Phase B. The owner
formally accepted Phase B at `e5bae03df8e5e83ffbad3170e7bd8e0b7d4496ca`,
Phase C at `ea52f5eb00701fdcf7d6c8162d128ea8ac95f985`, and Phase D at
`50cbb0c469376910ebcffe6f4798e8fc18596b91` on `mobile-dev`. The established
verification deferrals and release gates remain in effect.

## Objective and baseline

Make the native app a complete alternative to the authenticated web workspace.
Use phone-appropriate navigation, controls, and financial visualizations while
preserving CashContour's identity, existing account, and shared server rules.
The [Product Spec](PRODUCT_SPEC.md) defines current behavior, the
[Design System](DESIGN_SYSTEM.md) governs visual decisions, and the
[Tech Decisions](TECH_DECISIONS.md) govern architecture and data rules.

The shipping Android app has Google sign-in, browser setup handoff, persistent
sessions, actual Monthly Snapshot totals, filtered and paginated history, and
recoverable expense creation. Its native tabs are Dashboard, Transactions,
Add Expense, and Account. The [completed MVP plan](MOBILE_IMPLEMENTATION_PLAN.md)
and [API reference](MOBILE_AUTH_API.md) retain implementation and verification
details. The [production acceptance record](DEPLOYMENT.md#december-6-2026-acceptance)
records the Android release and its operational safeguards.

## Feature inventory

The inventory reflects existing code in the [web workspaces](../app/%28app%29/),
[web actions](../actions/), [shared server operations](../lib/server/),
[mobile API](../app/api/v1/), and [Expo app](../mobile/src/). The API column
describes capabilities to add. Route names and payloads are decided within
each milestone.

| Authenticated web feature | Native today | Existing server work | Proposed API and native surface | Parity acceptance |
| --- | --- | --- | --- | --- |
| Google authentication and required currency/time-zone setup | Existing-account Google sign-in, SecureStore refresh, setup status and browser handoff, logout | Shared setup-state and preference reads, web setup actions, mobile session services | Keep existing auth and account contract. Improve setup handoff and resume if needed. Review web-first onboarding and any first-account entry separately | Same internal account and records on both clients. Incomplete setup blocks financial routes. Refresh, revocation, and account switching clear stale data |
| Monthly Snapshot and month selection | Current-month actual income, expenses, and net | Shared actual totals in `lib/server/financial-reads.ts`; broader web dashboard loader in `actions/dashboard.ts` | Add selected-month read capability and a native month selector with explicit actual/projected context | Exact web totals for the same selected month, including empty months and local month rollover |
| Recent transactions, monthly cashflow, and monthly spending breakdown | History available on Transactions | Shared transaction reads and web dashboard aggregates | Expose existing summary and breakdown data for compact recent rows and category/subcategory drill-down | Actual expense records only, consistent month and filter context, chart data accessible by text |
| Add income or expense | Expense only with durable receipt and explicit reconciliation | Shared create validation and classification checks, web create action, mobile expense writer | Extend creation with explicit typed input while preserving the original expense and reconciliation contracts. Reuse an Add Transaction form | Expense remains the default. Changing type clears classification while preserving other fields. Exact amount and one record after repeated or ambiguous submit |
| Edit and delete transactions | History is read-only | `actions/transactions.ts` and shared transaction validation | Extract transport-neutral owned operations, add detail and mutation capabilities, and build edit and confirm-delete flows | Preserve an existing archived classification. Handle stale edits safely. Deleting a linked transaction restores the planned item to unhandled and retains write receipts |
| Transaction history and filters | Month, type, category, subcategory, archived history and cursor paging implemented | Shared reads and account-and-filter-bound cursors | Keep current API and refine navigation, filter reset, detail entry, and refresh where needed | Selected month survives filter reset. Type/category choices cascade. Concurrent changes and retries do not expose another account or duplicate pages |
| Categories and subcategories | Category references in filters and expense entry | Shared reference reads and web actions for owned category/subcategory management | Add management reads and mutations, active/inactive filters, and edit, archive, and restore screens | Preserve type, scoped uniqueness, optional subcategory ownership, archived history, and the web's atomic multi-field save semantics |
| Planned bill and planned income templates | Absent | Separate web actions and validators for both template types | Expose shared list and template mutations; add unified Planning navigation, bill/income forms, and active/inactive controls | Preserve template names, amounts, classifications, Source and Note, day 1–28, and existing activate/deactivate and delete rules |
| Monthly planned occurrences and candidate linking | Absent | Web dashboard loaders and mark, skip, link, and undo actions for each type | Add selected-month statuses, eligible-transaction lookup, and atomic occurrence mutations. Surface relevant actions in Planning and dashboard | Generated handling posts one normal transaction; linking adds none. Undo deletes only generated transactions. Preserve skips, historical status, uniqueness, eligibility and forecast relationships |
| Forecast, projected net, and safe-to-spend | Absent | Existing dashboard loader and `lib/forecast/` | Expose display-ready names, periods, exact amounts and confidence; add compact Outlook cards with explanatory context | Match current/historical/future month rules and fallbacks. Keep remaining spend combined and preserve negative safe spend. Pending income affects projected net without increasing safe to spend |
| Daily and weekly safe spend, spending pace, and planned-income realization | Absent | Web dashboard and forecast helpers | Extend dashboard reads and show existing windows, comparison context, and actual-versus-planned amounts | Preserve history eligibility, active planned-bill category exclusions, remaining-day rules, and realization above 100% when applicable |
| Needs Attention and pending-plan dashboard summary | Absent | Web dashboard signals and pending summaries | Return ordered signals and existing plan status. Link native cards to the relevant workflows when those surfaces land | Same deterministic signals and cap, including the current-month pace comparison and selected-month visibility. Web-equivalent empty and handled states |
| Total Balance and balance adjustments | Absent | Web dashboard balance loader, `lib/balance/`, and balance-adjustment actions | Add a separate range read, adjustments list and mutations, native chart and range controls, and add/edit/delete forms | Support the web's completed-month/year ranges. Preserve carry-forward, negative balances, history and empty states. Adjustments stay out of transaction totals and forecasts |
| Historical Insights | Absent | Scoped web loader in the Insights page and helpers in `lib/insights/` | Extract account-scoped reads for cashflow, typical results/spending, composition, category trends and comparison, drivers, unusual months, and year-over-year. Add section navigation, selectors, and compact charts | Match the web's shared and independent period controls, completed-period series, archived history, category eligibility and zero-activity rules. Current-month comparison stays outside completed-period conclusions |
| CSV import | Absent | Web preview and confirmation handlers, with `lib/import/server.ts` | Add bearer-authorized file preview, mapping and explicit confirmation using the same scoped services. Use a platform file picker and a review screen | No writes before confirmation. Keep row and upload limits, aliases, invalid-row explanations, explicit mapping, and one-confirmation duplicate protection |
| CSV export | Absent | Web settings download route and `lib/export/csv.ts` | Share account-scoped CSV generation with a bearer download. Add month selection and user-initiated save/share | Export only selected-month records for the verified user, with exact amounts and existing CSV format. No unintended local disclosure |
| Account settings, theme, and accessibility | Read-only account preferences and logout; finance surfaces follow device appearance | Shared preferences, a web time-zone action, web Light/Dark preference; native palette and fonts already exist | Add time-zone mutation and cache refresh; keep currency policy and device logout. Add native appearance choice if approved and reuse accessible primitives | Time-zone changes refresh dates and financial periods. Preserve web setup/currency behavior. Verify both themes, readable amounts, touch targets, focus, and dynamic text |

## Proposed phases and acceptance

### A — Design foundation and navigation

Implement the [approved hybrid shell](MOBILE_DESIGN_SPEC.md#2-application-shell-and-navigation)
with Dashboard and Insights flanking a global Add Transaction action, and a
drawer for Transactions, Categories, Planned and Settings. Establish shared
CashContour palette, typography, accessibility and appearance behavior.
Exercise the six workspaces and contextual Add flow using an isolated native
preview with fictional records, while keeping the live native MVP operational.
The [native dependency advisory record](MOBILE_DEPENDENCY_ADVISORIES.md)
documents the SVG-related transitive findings for release review.

The shared monetary display implements the conditional **View full amount**
sheet for measured overflow. The Android emulator verified the correction in
Light and Dark at 320 dp and 339 dp with 145% text scale, including ordinary
values, signed maxima and localized formats. Exact clipboard round-trip,
separate row activation, Close and Android Back passed. Lint, typecheck and
62 targeted tests passed. TalkBack, VoiceOver and iOS rendering remain open.
Retain the fresh EAS archive inspection and signed physical iOS release gates.
See the [design verification record](MOBILE_DESIGN_SPEC.md#114-final-amount-inspection-verification).

**Accept when** the owner has reviewed the implemented representative flows
against the [review matrix](MOBILE_DESIGN_SPEC.md#112-representative-review-matrix),
including native Back, focus return, keyboard access, large text, and legibility
in both themes on compact and larger phones.

### B — Transactions and category management

**Status** — Formally accepted by the owner at
`e5bae03df8e5e83ffbad3170e7bd8e0b7d4496ca`. Phase B builds on the accepted Phase A
revision `a015d644349548d662abda388a68285bff5923fb`.

Authenticated Add Transaction now supports income and expense. Transactions
includes filtered history, dedicated details, editable records and confirmed
deletion. Categories supports creation, staged subcategory edits and explicit
archive or restore. Category management can open from a transaction draft.
The installed Android pilot still uses its existing API paths. [API contracts and reconciliation](MOBILE_AUTH_API.md#phase-b-transaction-and-classification-records)

The disposable PostgreSQL fixture verified the native handlers and web actions
against the same records, including exact Decimal totals, revision conflicts,
planned occurrence deletion, archived history and committed or rolled-back
write recovery. Android emulator evidence used the actual native screens and
isolated bearer transport with a seeded fictional session.

The first physical Android review at `d52036645094417283412ba5bd5747ac26c0b7ad`
recorded eight satisfactory areas: expense and income, concurrent edits,
interrupted save, transaction deletion, category management, subcategories,
contextual category management (B-R01), and overall native experience. History
and filters and Transaction editing remain open for the final owner review.
The owner approved centered classification filter labels in Transactions
(B-R07). The approved alignment is recorded in the native design specification.
The accepted platform release gates remain in effect.

The final review candidate uses a shared web/native deletion revision that
covers associated planned occurrences (B-R02). The guarded PostgreSQL
regressions cover rejected stale deletion, cross-account isolation and
committed or rolled-back deletion, category edit, archive and restore with
exact-key replay, conflicting input, reconciliation and closed keys (B-R03).
The compact removal confirmation reads **Remove subcategories?** and explains
the effect on existing records (B-R04). The [isolated history seed](../tests/postgres/phase-b-owner-review.sql)
adds 80 current-month and 40 previous-month fictional transactions with
paginated classification matches (B-R05). The web Transactions list shows
available Subcategory, Source and Note (B-R06).

The final physical Samsung review at
`61c58fee2b794e467f48c10e5ad6caa5e0c9826e` confirmed History and filters,
including Load more, cross-client transaction editing and Source visibility, and
the centered classification filters. The earlier functional results still
stand. The owner reported a separate responsiveness issue (B-R08), with
roughly one second or more of perceived latency when opening, closing, saving,
and changing screens. Phase B remains at the owner-acceptance gate while that
issue is investigated and retested.

The Samsung investigation reproduced slow local actions. In a repeat without
Android trace collection, the development bundle took about 0.71 s to show a
warm classification picker. The same candidate, handset and APK took about
0.47 s with an optimized local JavaScript bundle. The traced development run
showed sustained JavaScript CPU use during local actions. The private HTTPS
read checks from the development PC took 9–23 ms. The candidate now uses
optimized JavaScript for the physical review, preserves the originating
workspace header behind nested screens, and reuses unchanged native history
sections and rows. The optimized local bundle retains the development APK,
and several measured interactions still exceed the proposed responsiveness
targets. In the final physical Samsung retest, the owner rated all eight
interaction areas Responsive, reported overall satisfaction and gave no
additional observations. This closes B-R08 for milestone acceptance. The
measured gaps remain tracked for optimized release verification. The owner
approved the documented verification deferrals and retained the release gates.

**Accept when** same-account Android and web agree after add, edit and delete,
history can still filter archived entries, category changes preserve existing
relationships, and concurrent or interrupted writes yield the verified result
once with a clear recovery path.

### C — Financial dashboard

**Status** — Formally accepted by the owner on December 14, 2026, at
implementation revision `ea52f5eb00701fdcf7d6c8162d128ea8ac95f985` on
`mobile-dev`. Phase C builds on the accepted Phase B revision
`e5bae03df8e5e83ffbad3170e7bd8e0b7d4496ca`.

Dashboard now loads the independent completed-month ledger and
selected-month cards from the same authoritative calculations as web.
It supports exact chart inspection, category and subcategory drill-down
into Transactions, read-only planned state, Needs Attention and recent
transactions. Balance adjustment management uses shared stale-record
checks and the existing native durable receipt workflow.
[Contracts](MOBILE_AUTH_API.md#phase-c-dashboard-and-balance-adjustments)
· [Guarded PostgreSQL verification](MOBILE_POSTGRES_VERIFICATION.md#execute-the-approved-stage)

The guarded integration scenario establishes 300.00 safe to spend, 30.00
daily, 210.00 weekly, 550.00 projected net, and 200.0% planned-income
realization. An adjustment changes only the completed ledger. The web
Dashboard and the private native HTTPS route agree on the rich review
account. Web stale editor verification kept the draft through a deliberate
revision refresh. On the physical Samsung, the full balance card, month
selector and Snapshot figure fit at 411dp. The selected drill-down preserved
the Dashboard on Back, and the adjustment editor kept Save above the open
Android keyboard and focused the invalid amount. Some measured navigation
actions remain slower than the suggested performance targets. Android and
iOS JavaScript exports passed.

| Owner review | Reviewed implementation | Result |
|---|---|---|
| Original functional review on physical Android | `83c181fbb665085c7cb09e94decf39572d95913d` | 12/12 Satisfactory, including responsiveness and web/native consistency |
| Focused corrections on physical Android | `ae10786d0e84853d1492ff9f0bf761f5eb993c5b` | 7/7 Satisfactory |
| Final C-R05 selector spacing inspection on physical Android | `ea52f5eb00701fdcf7d6c8162d128ea8ac95f985` | 4/4 Satisfactory |

The owner reported no additional observations. The independent ChatGPT review
recommended formal acceptance and identified no remaining milestone blockers.
All six findings are closed for milestone acceptance.

The acceptance criteria covered web and native parity for current and
historical months, including empty data, negative balances, confidence states,
pending income and inactive months carried through Total Balance. Adjustment
operations affect only the completed-month ledger.

| Finding | Closure |
|---|---|
| C-R01 — Responsiveness | The original physical owner review rated responsiveness Satisfactory. The timing evidence and signed-build performance gate still apply. |
| C-R02 — Stale validation messages | Correcting a field clears or revalidates its own message while preserving feedback on other fields. |
| C-V01 — Web chart rendering verification | The owner verified the rendered web charts and web/native consistency in the original review. |
| C-R03 — Keyboard obstruction | The shared form viewport keeps focused fields and primary actions reachable. The focused review covered multiline editing, focus changes and draft retention with Android Back. |
| C-R04 — Control styling distinction | The focused review confirmed distinct editable inputs, outlined selectors and inline disclosure controls. |
| C-R05 — Balanced selector padding | The final inspection confirmed balanced visible padding within a separate 48dp touch target, including long labels and enlarged text. [Native design convention](MOBILE_DESIGN_SPEC.md#34-approved-shared-component-variants-11-december-refinement) |

Physical TalkBack and VoiceOver, signed physical iOS rendering, optimized
signed-release performance, and [dependency advisory review](MOBILE_DEPENDENCY_ADVISORIES.md)
remain release gates. The [existing mobile release gates](MOBILE_IMPLEMENTATION_PLAN.md#open-decisions-and-verification-gates),
including fresh EAS upload-archive inspection, remain in force. Production
release requires separate owner authorization.

### D — Planning

**Status** — The owner formally accepted the Android development milestone on
December 18, 2026, at `50cbb0c469376910ebcffe6f4798e8fc18596b91` on
`mobile-dev`. The owner approved acceptance with the unobserved scenarios
left open and the existing platform and production-release gates retained.
[Acceptance evidence and open observations](MOBILE_PHASE_D_ACCEPTANCE.md)

Add bill and income forms and monthly occurrence handling. Keep both template
types distinct in shared operations while exposing a coherent Planning
workspace. Add dashboard status deep links and the existing generated, linked,
skipped, and undo actions.

**Accept when** both template types agree on web and native through create,
edit, activation, occurrence generation, eligible linking, skip, undo and
deletion. Duplicate attempts leave one correct occurrence and transaction
result. Actuals, reserves, and projections retain their existing meanings.

The independent review follow-up separates inactive recurring status from
historical handling in Monthly details. Planned confirmations use the
persisted command and operation key for recovery. A recorded direct action
can complete from its matching detail after restart, including when a delete
removed the underlying plan. Closed receipts clear uncertainty and allow a
new confirmation. D-R03 delivers larger confirmation text on the destination
screen. The owner was satisfied with the revised notification on the Samsung.
The acceptance record lists the remaining action-specific and device
observations separately from the owner-confirmed results.

### E — Insights

**Status** — The owner accepted the E1 web baseline, shared reads, mobile API
and typed client at `57e72cf75879904df677a5cefd2dd57adc20ac7f` after independent
review. The owner accepted E2 Cash flow at `f615d6d50ca321fcabfc15eb5b52aebd564722fa`
on `mobile-dev` as an Android development milestone after independent review
and six successful focused Samsung retests. The owner accepted E3 Spending
habits at `dd07b9f954deef8b3b3ecf7cd6db7899874c361a`. The owner formally accepted
E4 Changes and consolidated Phase E at `fdfea859d45af5afcbb4ed8b619c0aea78c5738b`
after all six focused owner checks passed. E3-R03 is closed. The accepted
financial presentation includes the documented percentage-rounding and
extreme-precision limitations. E3-V01 and E3-V02 remain closed. The E4 record
retains the outstanding observations and platform and release gates.
[Implementation plan](MOBILE_PHASE_E_INSIGHTS_PLAN.md) ·
[E1 verification](MOBILE_PHASE_E1_VERIFICATION.md) ·
[E2 acceptance and verification](MOBILE_PHASE_E2_VERIFICATION.md) ·
[E3 verification and owner checklist](MOBILE_PHASE_E3_VERIFICATION.md) ·
[E4 verification and owner checklist](MOBILE_PHASE_E4_VERIFICATION.md)

Expose existing historical analysis server-side and build touch-friendly
charts, text summaries, and independent period/category controls. Use the same
source for web and native calculations.

**Accept when** equal periods yield identical data and explanations, including
first-activity boundaries, inactive completed months, archived categories,
thin history, and category comparisons. Charts remain usable with large text
and screen readers.

### F — Settings, CSV, and final usability

**Status** — The owner formally accepted Phase F and the consolidated native
parity programme at `3011a01b7a04d957f7599f287355983f8acb9f9b`. All six
focused owner checks passed. Release verification gates remain open.
[Phase F implementation plan](MOBILE_PHASE_F_PLAN.md) ·
[Phase F verification and formal acceptance](MOBILE_PHASE_F_VERIFICATION.md#formal-owner-acceptance)

Complete account time-zone editing, CSV preview/confirm and scoped export.
Review onboarding handoff improvements, appearance settings, and consistency
across the whole app. The owner reviews file save/share behavior and any
onboarding beyond the current browser handoff before implementation.

**Accept when** time-zone updates are reflected throughout both clients,
CSV import writes only confirmed mapped rows, export matches the chosen
month, and the native usability review closes important cross-screen findings.

Phase A informs the later screen work. Shared calculation and API preparation
can proceed within the selected milestone while UI designs are reviewed.
Phase B establishes write and reconciliation patterns for C, D, and F.
Forecast reads in C can precede Planning, since they use the existing server
state. If end-to-end plan handling is the higher-value milestone, prioritize D
or split C into financial reads and a later planning-action pass. Chart
patterns from C carry into E. Keep accessibility checks in every phase.

## Cross-cutting safeguards

- Keep exact PostgreSQL numeric and Prisma Decimal values through calculation
  and serialization. Clients format decimal strings and use chart-only numeric
  conversions. Derive dates, ranges, and defaults from the confirmed account
  time zone. Share authoritative calculations and apply existing validation.
- Derive the account from the verified bearer session and guard completed
  setup before financial work. Verify related record ownership in the same
  operation. Reuse the bounded mobile executor and existing authentication,
  rate-limit, and maintenance controls.
- Before adding each mutation, specify how simultaneous web/native changes
  are detected, how stale writes fail, and how the client resolves an unknown
  outcome. Enforce server-side uniqueness or durable idempotency as appropriate.
  Bind write keys to account, operation and normalized input and preserve
  existing receipts. Require confirmation for destructive actions, revalidate
  relationships in the write transaction, and refresh dependent views after
  a committed result. Avoid automatic retries of ambiguous writes.
- Keep account-scoped queries with session-lifetime caching. Cancel in-flight
  requests and discard cached records and draft state at sign-out, account
  switch or loss of setup. Invalidate affected month, filter and category views
  after writes and account-local rollover.
- Preserve the installed APK's existing authentication, request/response
  shapes, expense defaults, write keys, reconciliation, and cursor behavior.
  Introduce additive contracts or a separate version when required.
  Preserve web action contracts and existing operational rollback.

## Verification and release

Reuse signed Android login, isolated pooler, ingress, migrations, production
session and maintenance evidence. Test changed contracts with focused
regressions for financial outcomes, concurrency, auth, and ownership. Exercise
new flows with isolated fictional data and check both clients against the
same expected records. Include the old APK contract in regression coverage.
Use the [independent reviewers](../AGENTS.md#subagent-review-policy-important)
by impact and include Mobile UX review with rendered evidence for substantial
native changes. Verify Android on device when the change warrants it. Preserve
iOS compatibility in each slice and perform physical signed iOS acceptance
before an iOS release.

Land verified milestones via fast-forward on `mobile-dev`, which Vercel
excludes from automatic builds. Keep the existing web and owner Android
installation operational. Request separate approval for production changes,
migrations, and applicable infrastructure or EAS operations. For every EAS
build, follow the [fresh archive inspection](../mobile/README.md#inspect-the-eas-upload-archive).
Use the existing [deployment procedure](DEPLOYMENT.md#android-owner-only-production-pilot)
for staged, compatible owner rollout and emergency disablement.

## Scope exclusions

Public pages and the synthetic demo are outside authenticated parity. Bank
sync, multiple accounts and reconciliation, multi-currency transactions,
budgets or envelopes, AI, additional login providers, new forecasting methods,
offline writes, and public app-store distribution require separate approval.
