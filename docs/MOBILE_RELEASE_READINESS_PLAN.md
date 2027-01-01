# CashContour Release Readiness and Hardening

**Status** · Approved with amendments for R1 and independent isolated R2
work. The accepted development baseline is
`mobile-dev` at `3011a01b7a04d957f7599f287355983f8acb9f9b`. The owner passed
all six Phase F checks and accepted Phases A–F. This plan defines the work
and evidence needed to assess a release candidate. Implementation, production
access and changes, paid EAS builds, signing for distribution, distribution,
and release require their applicable approvals. The installed owner-only
Android pilot and existing web workspace remain the compatibility baseline.
[Formal acceptance](MOBILE_PHASE_F_VERIFICATION.md#formal-owner-acceptance) ·
[Production pilot](DEPLOYMENT.md#android-owner-only-production-pilot)

## 1. Approved decisions and remaining approvals

| Decision | Proposed approach |
| --- | --- |
| CSV spreadsheet mitigation | Retain lossless CSV. Evaluate the working labels **CSV — Lossless** and **CSV — Spreadsheet viewing**. Present the proposed name, default placement, supported viewers, warning copy, limitations, transformations and rendered web/native interaction before implementing another export. |
| CSV duplicate comparison | Implement unambiguous comparison of existing fields on web and native. Preserve the current confirmation window, multiplicity, normalization and operation identity. |
| Candidate scope | Qualify the exact backend, private web, signed Android and signed iOS builds against isolated fixtures. Keep the existing owner-only audience. Approve the signing method, device access and any spend separately. Public submission and identity-provider changes are separate decisions. |
| Performance and operational budgets | Approve the final device and hosted targets after the baseline measurements. Approve migration lock and statement budgets, a restore window, recovery objectives, operator responsibilities and rollout observation windows before scheduling any live activity. |
| Release decision | Require the owner to review a completed evidence packet and approve each permitted production step. A blocked or unverified gate stays open with its evidence and impact. |

## 2. CSV security and duplicate handling

### Spreadsheet interpretation

Phase F confirmed that the shared CSV serializer preserves formula-like
text literally. Its quoting protects CSV field boundaries. Spreadsheet
viewers can still treat those fields as formulas, and handling can change
after a spreadsheet save and reopen. Preserve stored values and keep the
existing lossless export's header order, selected-month scope, exact
Decimal amounts and literal round-trip behavior.
[Phase F assessment](MOBILE_PHASE_F_PLAN.md#csv-spreadsheet-behavior) ·
[OWASP CSV Injection](https://community.owasp.org/attacks/CSV_Injection)

- Compare a clear warning on the current export with an additional,
  explicitly selected spreadsheet-viewing export. The additional option is the
  proposal if the supported viewer tests pass. A typed spreadsheet format
  may be evaluated separately if CSV behavior is unreliable. It changes the
  format and dependency scope and needs its own product approval.
- Test the supported applications and versions with fictional text across
  every user-entered textual column. Include leading equals, plus, minus,
  at signs, whitespace and control characters, Unicode variants supported
  by the tested viewers, quoted delimiters and embedded newlines. Use
  harmless fixtures and check opening, importing, saving and reopening.
  Record which combinations were directly observed and limit claims to them.
- Initially assess Microsoft Excel, Google Sheets and LibreOffice Calc where
  available and authorized. Record viewer version or identifiable hosted
  conditions and import settings. Also check spreadsheet conversion of dates,
  exact and large amounts, leading zeros, Unicode and textual identifiers.
- Byte-compare the existing export with the accepted baseline and re-import
  it to confirm literal text, headers, dates, currency values and legacy tag
  aliases. For any new output, document its transformations, keep financial
  amounts and scope intact, and verify that the UI distinguishes it before
  save or share. Keep viewers, logs and evidence free of real finance data.

### Duplicate and operation identity

Web and native currently join resolved transaction fields with a literal
pipe. Different Source and Note pairs can thus have the same comparison
key. Replace the joined representation with a field-by-field
comparison or unambiguous tuple whose types, ordering and text equality
agree on both transports. Match the accepted two-decimal normalization,
null-to-empty handling and account and date scope. Preserve the quantity
comparison against matching ledger entries in the current window.
[Phase F duplicate finding](MOBILE_PHASE_F_VERIFICATION.md#confirmed-isolated-postgresql-evidence)

- Verify false matches involving pipes, repeated rows, ordinal text
  comparison, empty and null values, quotes, Unicode and literal line
  breaks. Include an identical file started deliberately as a new operation
  under both matching and nonmatching comparison windows. Verify standalone
  identical transactions remain valid. Keep row order, classification
  resolution, existing records, selected-month results and counts consistent
  across both transports.
- Keep the operation key and request binding independent of transaction
  equality. Test repeat submissions and concurrent web/native writes,
  equal and changed-input replay, and recorded and closed outcomes.
  Demonstrate that old recorded counts remain authoritative after edits,
  deletions or a version change. Check pending drafts and request binding
  across the candidate, previous version and rollback. If staged state
  requires invalidation, prove safe recovery of the original operation
  before a new confirmation becomes possible.
- Repeat the full 10,000-row route flow with high-byte input, many distinct
  classifications and realistic existing history. Compare it with the
  baseline for request size, transaction lifetime, locks and result
  accuracy. Preserve one atomic write for transactions, authorized
  classifications and the durable outcome. A required schema or
  infrastructure change becomes a separate approval decision.

### Private files, isolation and recovery

- Check account changes, setup loss, expiry, logout and revocation while
  upload, preview, confirm, export and share are active. Review access checks
  for web cookies, native bearer sessions, draft ownership and relation
  ownership. Verify rejection cannot reveal another account's records,
  cached data, staged file, or outcome.
- Exercise cancellation, replacement, process death, restart, third-party
  provider failures and interrupted sharing. Inspect Android cache and
  iOS temporary Inbox behavior, platform backup exposure, provider grants,
  diagnostic logs and telemetry. Measure how long a receiving application
  can read the app-managed export and when cleanup occurs. Test expiry in
  the foreground and after a restart. Confirm the original import and
  intentionally saved or shared outputs survive.
- Test interruption before dispatch, while confirmation executes, after
  commit with the response lost, and after the response before local
  acknowledgment. Use controlled failures on isolated systems and record
  actual commit state, the persisted operation key, response visibility,
  recovery and records. Separately observe real device loss and restart.
  Prove retry and recovery do not create an extra batch.

## 3. Physical platform and accessibility verification

| Evidence surface | Required checks |
| --- | --- |
| Signed Android candidate and current installed pilot | Test the authorized candidate on the Samsung and a representative supported Android device or form factor. Verify signer, package, update and cold start, Google sign-in, session restore and revoke, browser setup, Data safety implications, and real document-provider and receiving-app flows. Exercise the installed pilot's existing API contract against the isolated candidate backend through an equivalent authorized client setup. |
| Signed physical iOS | Verify bundle ID, signing and entitlements, callback and signed Google nonce, account handoff and session restoration, Keychain behavior, native Files import, iOS Inbox cleanup, real share recipient and cancellation, foreground return, interactive Back and safe areas. Record tested OS and phone. Simulator and JavaScript-export evidence support diagnostics. |
| Authenticated private web | Verify normal Google OAuth and setup, existing Settings and CSV contracts, month and time-zone agreement, and representative Transactions, Planned, Dashboard and Insights parity under the same fictional account. Recheck the public demo's synthetic isolation and entry routes affected by the candidate. |
| Physical TalkBack and VoiceOver | Verify actionable names, roles and states, focus order and restoration, modals and pickers, invalid-row explanations, live confirmation and result feedback, chart alternatives and exact amounts, navigation and escape gestures. Record spoken behavior directly. |
| Responsive and motion behavior | Use Light, Dark and System at 100%, 130% and a higher supported text setting on compact (~320 dp) and larger layouts. Cover keyboard and scroll reach, visible focus, contrast and semantic cues, touch targets, zoom or scaling, unit and locale changes, reduced motion and system navigation. |

Run representative A–F journeys, including Dashboard and Total Balance
ranges, planned mark/link/skip/undo and category return, E2–E4 Insights
filters and Back restoration, Settings and CSV. Cross an actual account-local
midnight including a month boundary and a live network interruption. Check
account switching, setup loss, sign-out/in and theme persistence. Preserve
the earlier acceptance records and identify which outstanding cases each
new run closes. Preserve the documented precision and percentage behavior.
[Native design review matrix](MOBILE_DESIGN_SPEC.md#112-representative-review-matrix) ·
[iPhone test procedure](../mobile/README.md#prepare-for-an-iphone-test) ·
[MVP release gates](MOBILE_IMPLEMENTATION_PLAN.md#open-decisions-and-verification-gates)

## 4. Performance and stability

- Establish the accepted baseline and compare it with the same candidate
  revision in optimized signed builds and the protected, production-like
  backend. Hold data shape, device, OS, profile, connection, clock, theme and
  cache condition constant. Record cold and warm starts, interactive Neon
  wake and session restore, first financial render, common period changes,
  paging, chart and list responsiveness, picker/preview/confirmation,
  export to a consumer and recovery after disruption.
- Use representative, sparse, archived, extreme-value and large-history
  fixtures, plus the 10,000-row normal and high-byte CSV cases. Measure API
  size and timing, time in PostgreSQL and lock waits, memory and freezes on
  device, render and interaction timing and failures. Collect enough repeat
  runs for meaningful p50 and p95 estimates. For smaller samples, report
  counts and individual measurements. Separate server, device and provider
  measurements. Retain the Phase F loopback and Dev timing evidence.
- Proposed review rule. Investigate sustained regressions and timeout
  proximity before handoff, even when averages improve. Agree numerical
  device and hosted budgets from the baseline before the final test run.
  Require completion within the configured request and transaction budgets,
  representative concurrent traffic without data loss and a usable escape or
  recovery path under a slow connection. Keep a reproducible measurement
  method and distinguish measured results from estimates.

## 5. Migration, compatibility and recovery rehearsal

- Inventory exact pending migrations and checksums from the intended
  deployment baseline. Rehearse both a fresh migration and the upgrade from
  the current deployed schema with synthetic data on an isolated target.
  Use the locked Prisma version, explicit direct migration connection and
  TLS verification. Record project, branch, database, role, migration
  history, grants, backup/restore coverage and expected objects. Verify the
  exact sequence again before any separately approved live step.
- For `20261229120000_add_mobile_csv_import`, verify the unlogged draft
  and chunk tables, their bounds and cascades, account/session cleanup
  triggers, and the logged durable outcome with its constraints. Check
  lock behavior and latency on `User` and `MobileSession`, concurrent
  sign-in and writes, hosted driver and pooler behavior, and cleanup near
  expiry. Keep both staging table definitions and omit their data from
  authorized logical dumps.
  Prove that lost drafts safely require reselection and receipt recovery,
  while committed financial records and outcomes survive the rehearsal.
  [Neon PostgreSQL compatibility](https://neon.com/docs/reference/compatibility#unlogged-tables)
- Explicitly record the matrix for previous and candidate web/native clients
  against previous and expanded schemas and for candidate-to-previous
  backend rollback. Exercise previous web and mobile builds against the expanded schema and
  the installed APK contracts against the candidate backend. Check code
  rollback with the expanded schema, previously recorded and closed
  receipts, pending imports and account recovery. If maintenance is affected,
  rehearse its exact authentication, cadence, lock bounds, cleanup, and
  failure and missed-run alerts. Scope any proposed feature disablement so
  the existing owner-only Android API can keep serving the installed app.
  Prove that a pending operation cannot become a new batch during disablement
  or rollback. If recovery is unavailable, retain the pending marker and
  prevent a new confirmation until a compatible reconciliation path is
  restored. Obtain approval for a deployment or rollback strategy if safe
  compatibility cannot be established.
- Rehearse a timed restore to a separate disposable target and verify
  records, receipts, totals and acceptable data loss and recovery times.
  A code rollback leaves the additive schema in place. If migration fails,
  stop and compare prior and resulting catalog state and migration history
  before deciding on a reviewed forward repair or reconciliation. Live
  database restore, recovery that discards writes, and destructive rollback
  require their own explicit decision.
  [Manual migrations](DEPLOYMENT.md#manual-migrations) ·
  [Neon restore documentation](https://neon.com/docs/postgres/backup-restore/branch-restore)

## 6. Deployability and operational handoff

1. Recheck exact `mobile-dev` Vercel exclusion and verify final candidate
   SHA, previous healthy deployment, web build, backend and package
   provenance, application IDs and signers. Inspect a fresh exact-checkout
   EAS archive with the safety checker before every authorized cloud build.
   Record the approved profile, source SHA, archive check, artifact identity,
   native runtime compatibility and relationship to the reviewed bundle.
2. Audit both lockfiles for current advisories. Record advisory, dependency
   path, runtime or tooling reachability, compatible patch or explicit risk
   disposition, owner and required regression check. Include open SVG
   transitive findings and the Prisma, shadcn, Effect, minimatch and Zod
   tooling observations. Re-run generation, build and archive checks after
   approved dependency changes.
3. Qualify on local and authorized protected environments with synthetic
   data and separate credentials. Verify owner-only ingress, intended
   HTTPS origin and certificates, deny paths, bearer revocation,
   rate limits, auth/setup, scoped responses and maintenance alerts.
   Keep diagnostics free of credentials, row content and file identifiers.
   Record health signals, alert recipients, abort criteria, rollback
   responsibility and the observations expected after a candidate handoff.
   Capture a failed run and a missed run with test alerts on isolated
   infrastructure. Compare hosted settings with the release runbook once
   access is approved.
4. Prepare the eventual production sequence for explicit owner approval.
   Recheck restore readiness and previous artifact health, apply the
   approved compatible migration before dependent code, and prove current
   web and installed APK behavior at each step. Require separate
   authorization for merging, deploying or activating the candidate,
   production credentials, ingress or schedule changes, device distribution
   and any production rollback. Confirm applicable store login, privacy and
   account deletion obligations separately if public distribution is later
   considered.

[Build and deployment safeguards](DEPLOYMENT.md#deployment) ·
[Archived-build inspection procedure](../mobile/README.md#inspect-the-eas-upload-archive) ·
[Native dependency advisories](MOBILE_DEPENDENCY_ADVISORIES.md) ·
[Web dependency advisory exposure](DEPLOYMENT.md#web-dependency-advisory-exposure) ·
[Vercel rollback behavior](https://vercel.com/docs/deployments/rollback-production-deployment)

## 7. Sequence, evidence and exit criteria

| Stage | Deliverable and exit criterion |
| --- | --- |
| R1 — Baseline and local hardening | Establish repeatable local baselines and implement approved local work. Run General, Money Integrity, Data Isolation, Test Auditor and Mobile UX reviews. Resolve findings, repeat affected checks and request the remaining product and resource decisions. |
| R2 — Security and recovery qualification | Execute the independently authorized isolated tests. Complete any remaining hosted or platform-dependent coverage only with applicable authorization. Record regression, failure and restore evidence and gate status. |
| R3 — Signed platform qualification | After applicable approvals, verify exact signed builds, physical Android and iOS, assistive technology, file lifecycle and approved device performance budgets. |
| R4 — Deployment readiness | After applicable approvals, qualify the protected deployment, migration and rollback sequence, hosted performance, ingress and maintenance under approved budgets and observation windows. |
| R5 — Final owner release-readiness review | Supply the exact candidate, evidence, remaining risks and recommendation. Stop for the owner's release decision. |

These are execution checkpoints within the accepted product scope. Stop at
the initial hardening review after R1 and independently executable isolated
R2 work. Provide reasons, alternatives, risks, estimated cost where relevant
and a recommendation for each remaining approval. Qualify against numeric
budgets only after the owner reviews measured baselines and proposed
thresholds, migration budgets, restore objectives, responsibilities and rollout
observation windows.

Record source revision, backend deployment and web build, native artifact,
runtime configuration, application identifier, signing identity, both lockfile
identities and database schema. Include checksums where applicable. Distinguish
development client, JavaScript export, signed candidate and eventual
production artifact evidence. Assess every material change since
qualification and repeat the affected checks.

Proposed hold criteria include an unresolved account-isolation or data-loss
issue, duplicate commitment or incorrect counts, a regression in the installed
pilot or web, an unverified migration or recovery path, and an open required
platform gate. Record the evidence, user impact and next verification step
for every hold. Document owner-approved dispositions for other findings.

Maintain the [release-gate register](MOBILE_RELEASE_GATE_REGISTER.md) with an
identifier, severity, affected platform, required evidence, status, responsible
party, next action and approval for each item. Classify mandatory blockers,
correction or owner risk decisions, accepted limits, and optional post-release
work separately. Untested gates remain open.

The register must preserve the Phase D owner observations about recorded
activation/deactivation, unrelated-detail skip recovery, dirty-draft
isolation and final confirmation presentation. Keep the accepted Phase E
percentage-rounding difference and E1 extreme-precision boundary as known
limits. E3-R03, E3-V01 and E3-V02 retain their closed status. Carry forward
E4’s unobserved physical midnight and deliberate interruption checks, and
Phase F’s provider, cache, compact and platform evidence limits. Keep the
existing accessibility, signed iOS, signed-release performance, advisory,
EAS archive, ingress and release gates visible in the final packet.
[Phase D observations](MOBILE_PHASE_D_ACCEPTANCE.md#findings-and-outstanding-observations) ·
[Phase E disposition](MOBILE_PHASE_E4_VERIFICATION.md#formal-owner-acceptance) ·
[Phase F verification limits](MOBILE_PHASE_F_VERIFICATION.md#verification-limits)
