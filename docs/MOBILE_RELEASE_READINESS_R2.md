# CashContour R2 completion and R3 preparation

**Release recommendation is HOLD.** The owner accepted R1 and its isolated R2
evidence at `7ef55996e66d976f15d8709f9d097866cc668c47`. The current checkpoint
covers the approved warning, local recovery and performance evidence, dependency
dispositions and the signed qualification plan. Production release remains
unauthorized. [R1 evidence](MOBILE_RELEASE_READINESS_R1.md) ·
[Release gates](MOBILE_RELEASE_GATE_REGISTER.md)

## Lossless CSV and verification

The warning reads “Spreadsheet apps may treat some text as formulas or change
dates, amounts and identifiers.” Web Settings places it before **Download CSV**
and links it as the button’s accessible description. Native Settings places it
before **Export CSV**, exposes it as an accessibility hint, and repeats it in
Android’s existing Save/Share dialog. The existing iOS action continues to
open the system share sheet. The current lossless CSV remains the only export.
Another CSV mode and other spreadsheet formats are deferred.

- Guarded PostgreSQL verified native and web download byte equality, the
  selected-month attachment name, ordered fields, exact amounts, literal
  formulas and controls, quoted multiline and Unicode, and re-import parsing.
  The serializer, download routes, selected-month semantics, and both
  dependency locks are identical to the accepted source.
- Authenticated private web Settings showed the full warning in the export
  card. Keyboard focus reached the button and Chromium reported the exact
  description association and existing form action. The existing private
  proxy allows this page and excludes the download route. Download bytes were
  exercised through the authenticated route in the guarded fixture. The
  private browser rendered the export card and had missing shell assets.
- Physical Samsung A14 5G, Android 15/API 35, existing `com.cashcontour.dev`,
  loaded the optimized candidate bundle. The Settings warning wrapped in full
  and the destination dialog showed the warning, Cancel, Share and Save.
  Cancel returned to Settings. The March fixture reached Android DocumentsUI
  via Save and the Android system Share chooser showed `transactions-2026-03.csv`.
  Cancelling each destination returned to the selected month. No external
  save destination or share recipient was selected. Device evidence is from
  the development client. Signed artifacts,
  spoken TalkBack and VoiceOver, and real iOS Files destinations remain open.
- Calc and Google Sheets retained the interpretation/re-save risks documented
  at R1. Excel remains unverified. [Viewer evidence](MOBILE_RELEASE_READINESS_R1.md#2-spreadsheet-assessment-and-owner-decision)

## Recovery and migration

`MOBILE_CSV_CONFIRMATION_PAUSED=true` blocks native confirmation after account
authorization and completed-setup validation. A valid paused request returns
the existing temporary-unavailability response. Reconciliation remains on the
existing authenticated route, including the same account rate limit. A
simulated lost COMMIT response recovered the original counts and month. While
paused, recorded outcomes remained readable, an unused key closed without
ledger writes, and a delayed confirmation lost to same-key closure. After
reopening, the closed key still conflicted. The compatible native client kept
the key on the 503, across restart and until acknowledgment, and blocked a
replacement operation. There is no automatic new batch.

The exact-source mixed-version matrix passed again with the original Phase F
source `3011a01b7a04d957f7599f287355983f8acb9f9b` and the R2 candidate sharing
one guarded database. An older draft confirmed on R2, and both backends
returned the same recorded outcome and respected closed or changed keys. An
unresolved draft confirmed on the original executor reproduced its false
duplicate skip. R2 returned the original durable outcome in that case,
which is why legacy confirmation is excluded from a safe rollback.

The legacy parsers at `578b3e18f9dc04a9af2716f4424931859bf247e8` and
`fdfea859d45af5afcbb4ed8b619c0aea78c5738b` lose the CSV identity when opened
against the same Phase F storage. The production MVP and pre-F parsers clear a
CSV-only credential. When they understand an accompanying expense or mutation,
they can restore that other marker and then persist a refreshed credential
without the CSV key. In-memory execution used synthetic markers. A physical
downgrade was unnecessary and remains unauthorized for the installed pilot.

Keep the Phase F-or-newer client, storage and origin with an R2-compatible
backend on the Phase F schema. The pause controls new admission. Switching a
flag does not stop work already admitted or update old deployments. Require
all eligible routes fenced, admitted operations drained, and each accessible
pending client reconciled on the original key. Keep reconciliation available
for offline clients and prefer compatible forward repair. No automatic
historical deduplication or reconstruction from mutable transactions can
substitute for a recorded outcome. [Containment runbook](MOBILE_CSV_ROLLBACK.md)

Pinned loopback PostgreSQL 17 verified the TLS hostname and CA failure cases.
Prisma 7.10.1 applied exactly the Phase F migration after the 13 prior
migrations. The final local command took 1,329 ms. A separate local database
restored in 178 ms and retained the exact `123456789012.34` amount, one recorded
and one closed outcome, all staging definitions and both cleanup triggers.
Unlogged staging rows were excluded. Web on the pre-F schema and candidate
Phase F transport, feasibility, account isolation and recovery passed. These
timings do not establish hosted locks, privileges, PITR, restore or routing.

## Proposed qualification budgets

The paired local run used Node 24.15.0 on Windows, an Intel Core i5-13400F,
and pinned PostgreSQL 17 over verified loopback TLS. Control A was the accepted
R1 source. B overlaid the exact R2 import operation source on that control.
Both ran the same R1 harness, identical shape and byte counts, unchanged
execution limits and common locked dependencies. Each pair used one freshly
provisioned cluster, cleared synthetic account/rate-limit state before the
second run, and alternated which source ran first. One separate warm-up pair
was excluded. An earlier attempt to reuse a single cluster for all repeats
hit an executor `transaction_failed` in the control and was excluded in full.
The earlier failure's exact cause was not established.

| Pair (order) | A executor | B executor | A full API flow | B full API flow |
| --- | ---: | ---: | ---: | ---: |
| 1 (A, B) | 903 ms | 930 ms | 10,524 ms | 10,766 ms |
| 2 (B, A) | 893 ms | 893 ms | 10,546 ms | 9,873 ms |
| 3 (B, A) | 992 ms | 856 ms | 10,236 ms | 10,931 ms |
| 4 (A, B) | 885 ms | 919 ms | 10,529 ms | 11,210 ms |
| Median | 898 ms | 906 ms | 10,526.5 ms | 10,848.5 ms |

Both sides passed all measured cases. The full flow stages 28,867,818 bytes
then parses, maps, reviews and confirms 10,000 rows. The executor test includes
acquisition and COMMIT with 21,128,899 transaction parameter bytes and 10,000
new categories and subcategories. The candidate full-flow median was about 3%
higher, with pair results in both directions. Four pairs cannot establish p95
or distinguish run-to-run noise from a small implementation effect. The
isolated test does not include physical device, hosted networking or database
wake time.

Compare identical workloads on matched devices, backend, fixture, network
and power state, with 30 warm observations per applicable stratum and cold
start/database wake measured separately. Report median, p95, failure count
and attributable endpoint/DB timings. Investigate p95 regression greater than
20% versus the matched control even when absolute thresholds pass. The local
paired measurements are limited to the executor and authenticated CSV API path.

| Area | Proposed budget for owner approval | Evidence required at qualification |
| --- | --- | --- |
| Signed device | p95 to usable warm navigation ≤500 ms, cold launch to usable workspace ≤4 s excluding interactive OAuth, and 100-row export tap to system destination ≤3 s on agreed stable Wi-Fi | Signed low-tier Samsung and supported iPhone, with device, OS, cache, thermal and network strata recorded. Verify visible progress and safe cancellation independently. |
| Hosted API and import | p95 ≤1 s for representative warm read calls, warm 10,000-row route series ≤20 s, and 10,000-row confirmation executor including acquisition ≤2 s p95. Measure wake separately and review any end-to-end cold 10,000-row path over 35 s. | Capture upload, preview, review and confirm spans, lease/lock/statement spans, cold latency, exact counts, zero valid-fixture timeouts or unexpected 429/5xx in the predeclared workload. Preserve existing per-account limits, 1.5 s lock and 3 s statement bounds. |
| Additive migration | 1.5 s lock acquisition and 30 s statement cap for the supervised DDL rehearsal, and no blocked interactive writer beyond that lock budget. Abort and investigate contention or unexpected schema/state. | Direct verified TLS on an isolated production-like fixture, migration role, pool/PITR privileges, history and constraints, prior APK and new backend matrix, held-lock rehearsal and measured impact on adjacent writes. |
| Recovery | No committed ledger or receipt loss for code rollback. Target safe pause/route verification within 10 min, pending-key reconciliation p95 ≤3 s after a compatible healthy path returns, isolated restore and verification within 30 min. Keep confirmation paused when authoritative outcome coverage or drain is unknown. | Both operation-lock orderings, 503/429, app restart, delayed replay, alias and worker fencing, receipt and transaction consistency after restore. Live disaster recovery and achievable infrastructure RPO need separate evidence and agreement. |
| Observation | 30 min closely supervised, then observe through a complete hourly maintenance cycle, including final state and both alert paths. | Named release and database operators, request/error and recovery thresholds, bounded cleanup, operator interruption/rollback plan, privacy-safe artifacts. |

## Dependency advisory dispositions

The unchanged R1 lockfile audit recorded 14 web and 27 native entries, including
transitive parent entries. These are scoped reachability findings, not owner
acceptance of residual risk. All packages and SDKs remain pinned. Use checked-in
inputs, locked installs and recognized registries for qualification. Recheck
the actual lockfile and tooling after any approved change.

| Path | Reachability and compatibility evidence | Proposed disposition |
| --- | --- | --- |
| Web direct Zod and shadcn CLI | App validators import direct Zod 4.6.7. The reviewed advisory fix is 4.6.6 on this line. The installed shadcn command chain carries Zod 3 and TS Morph/minimatch, whereas the app imports its Tailwind stylesheet. The candidate shadcn parent metadata advertises Zod 4 but TS Morph still needs resolution review. | Direct app parser outside the cited range. Review a supported shadcn patch or parent upgrade separately with generated component and build snapshots. Keep registry configurations and generators trusted. [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |
| Prisma CLI/config → Effect and MySQL tooling | The app uses the generated client and PostgreSQL adapter. Checked-in Prisma config drives generate and migrate. The cited MySQL mode is outside this stack. Effect is present in build/rehearsal tooling. Prisma audit’s major upgrade would cross the pinned client/driver line. | Seek Prisma-supported patch and compatible Effect path. Require locked install, generate, build, TLS migration, restore and app matrix before choosing a change. [Effect](https://github.com/advisories/GHSA-7589-6fvf-x4pw) · [mysql2](https://github.com/advisories/GHSA-f763-mv98-7rv9) |
| Web Recharts → es-toolkit and tooling-only Hono, semver, js-yaml and glob packages | Checked the installed Recharts import paths. It uses selected collection, tooltip and chart helpers and does not import the cited `compat/template` entry. CashContour supplies app-defined chart keys. Hono comes through tool dependencies and the app uses Next.js route handlers, with no AWS Lambda Hono adapter. Remaining audit paths lead to build/lint/config processing. | Retain pending an owner residual-risk decision. Validate supported, in-range parent patches first with exact chart values, export and web build checks. Use trusted build inputs for config and glob parsers. [es-toolkit](https://github.com/advisories/GHSA-mc5p-3gj7-h877) · [Hono](https://github.com/advisories/GHSA-fchq-xxfc-3c5m) |
| Native Expo/React Native tooling → cross-spawn, minimatch, node-forge, ws, js-yaml | Expo CLI, fingerprint, Metro/prebuild and React Native dev middleware are authorized development/build paths. The locked `cross-spawn` override is 7.1.0. The cited Windows advisory is fixed in 7.1.1. Production-mode Hermes export does not qualify build-host or debugger tooling. JSON/CSV data has no application path into these tools. | Prioritize a separately approved 7.1.1 compatibility rehearsal with Windows commands, lint, Metro/offline build, archive and native export, and assess node-forge/ws/Expo patches against official SDK support. Reject automatic Expo downgrade. Keep Metro private and workspace inputs trusted. [Windows advisory](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| Native SVG selector and DOM chain, and React Native / virtualized-lists | Runtime SVG drawing uses app-defined primitives on native. Checked for `SvgXml`, `SvgCss`, URI SVG and external selector paths. File contents and classifications are plain data/text. SVG 15.16.2 retains the css-select 5 range. Replacing it across an incompatible major may affect chart rendering or native module alignment. React Native 0.88.2 exists. The relevant audit parent entries also include dev middleware chains. | Keep SVG inputs app-defined. Review an SDK-supported selector/DOM chain or upstream patch and exercise all financial charts, assistive alternates, runtime exports and both signed builds. Confirm React Native patch alignment with Expo before considering a virtualized-lists change. [Installed SVG chain](MOBILE_DEPENDENCY_ADVISORIES.md) |

## Signed R3 plan awaiting separate authorization

| Target | Device and build approach | Required decision |
| --- | --- | --- |
| Android | Existing physical A14 5G, API 35, plus a supported lower-bound OS device or emulator for layout/regression. Qualify an optimized, signed isolated APK using the development identity `com.cashcontour.dev` and authorized signer with isolated origin. The existing `development` profile is Metro-oriented. A standalone internal qualification profile needs approval. Plan a separate upgrade and compatibility rehearsal for the installed owner pilot `com.cashcontour`. Its current `android-owner-pilot` targets production and pins versionCode 1. | Confirm candidate identity, signer certificate fingerprints, device and installed-pilot compatibility rehearsal method. Any production identity/artifact, version-code change, provisioning/registration or replacement of installed pilot needs separate approval. |
| iOS | Supply one physical iPhone on a supported iOS version with Files and VoiceOver. Cover the lowest actually supported OS and 320 dp equivalent via an additional device or simulator as applicable. Existing config uses `com.cashcontour.dev`. Prefer a separately approved optimized ad hoc build with correct Apple team, allowed device, registered bundle ID, Google iOS client/audience and signed callback/nonce proof. The repository has no standalone iOS qualification profile. | Confirm device, Apple team and signing/profile, callback registrations, Mac/Xcode or EAS quota and permitted distribution scope. TestFlight or another distribution method requires separate authorization. |

Record exact source and build environment, app ID, version/build number,
signing certificate fingerprints, native SDK and bundle/runtime identities,
locked dependencies, safe archive checksum, artifact SHA-256, backend origin,
web build/deployment, schema revision, fixture identity and device/OS. Use a
fresh **exact-checkout and profile** `build:inspect` archive and the repo’s
safety checker before any authorized cloud upload. Limit installed tester
access to the approved device and account. Use the existing credential flow
and avoid publishing keys, signed artifact URLs or device identifiers.
[Archive procedure](../mobile/README.md#inspect-the-eas-upload-archive) ·
[Expo internal distribution](https://docs.expo.dev/build/internal-distribution/)

Run TalkBack and VoiceOver with default and large text, light/dark, narrow
layouts, reduced motion, accessibility focus order and return, chart data
alternates, announcements, and keyboard navigation on web. Verify the warning
before browser download, Android Save/Share, and iOS Files/Share. Test provider
errors, cancellation, private lifecycle, restart, sign-out/setup transitions in
the correct state, offline loss after commit, preserved key on upgrade and
recovery across the approved backend matrix. Record timing and actual system
consumer file lifetime. Carry the remaining Phase D/E/F observations in the
register. Hosted exercise uses a separately approved protected target and
fixture at the hosted qualification checkpoint.

Cost proposal for review is one optimized build per platform with one retry
per platform reserved, first checking existing quotas and credentials. Expo
currently lists 15 Android and 15 iOS builds on Free, with Starter at $19/month
plus usage. Actual entitlement and remaining quota were not verified. An
existing Mac/Xcode and physical devices can avoid cloud build expenditure.
Apple lists USD 99/year or local equivalent if a new membership is needed for
the selected ad hoc distribution route. Use borrowed or owner-provided devices
where available. Additional hardware/time and any billable build need an
approved cap before execution. [Expo pricing](https://expo.dev/pricing) ·
[Apple membership](https://developer.apple.com/programs/whats-included/)

## Independent reviews and artifact provenance

| Reviewer | Result |
| --- | --- |
| General correctness | Flagged admitted confirmations that can outlive a pause. Reviewed the documented fencing/drain requirements and reran the review once. No unresolved issue in the isolated change. Hosted fencing and drain remain blocking. |
| Money Integrity | Checked selection, precise amounts, output ordering, literal fields and atomic recorded counts. No substantive finding. |
| Data Isolation | Confirmed pause follows the same auth and setup guards and recovery retains account/key scoping. Executed both historical parsers against synthetic marker shapes and confirmed the downgrade hazard. |
| Test Auditor | Confirmed the focused rollback and export cases, flagged the missing hosted drain proof and requested the version matrix rerun. Rendered web and Samsung checks followed the source review. |
| Mobile UX | Inspected actual Samsung warning and dialog captures and the accessibility hint/growth behavior in source. No substantive finding. Spoken screen-reader behavior, max text scaling and signed platforms remain open. |

The associated branch publication record states the exact checkpoint SHA and
the observed Vercel disposition. The parent revision is the accepted R1 SHA
above. Web and server tests passed (359), as did native tests (153), both lint
and typechecks, and the isolated production-format web build. The private web
build ID is `gYKLLFNOz-TO4OOZ-9bWT`. Android and iOS exported optimized Hermes
JS locally. The Samsung loaded the optimized bundle over temporary USB Metro
port 8096 with the existing isolated backend origin. The installed Dev APK
hash matched R1. The package locks and Prisma artifacts match the accepted source.

| Artifact | SHA-256 |
| --- | --- |
| Web `package-lock.json` | `E1538B8B1C9013B00DD7C3B13653EF510F3153C808E15902111F57FBE7665743` |
| Mobile `package-lock.json` | `8937EAC0CB82A305996A7464F762373DAF5FA70D53315054F99B8838B9C08FB9` |
| Prisma schema | `9267F1E0611300A1DA96A6114DC9BEA233DA33DDE1BE0A167BDF59B63E089DA0` |
| Phase F SQL migration | `9E8C1AB34745536570DC100C6E1D033B9CEE63163206310902431E778AB9EA34` |
| Android `entry-5fa193d9a06d4433fc77d9aa26d82e5a.hbc` | `2A6889E058C1FE625D7938A05B6E165B7AB9509390E5300F50A639CA58FDEB13` |
| iOS `entry-d3eb4b8d5d47798c81cbf8ef79ad5241.hbc` | `0147B92F841411DBE11CCBB2370F343C61BC1B5DEB44175811E77F561FF26567` |
| Installed Phase F Dev APK (`com.cashcontour.dev`) | `CEB6301F452023A8A391BC343038E57DA2FA8D3C735C3CFD2EAB0772A8838157` |

## Owner review

- Review the admission pause, worker fencing and drain procedure and compatible
  rollback floor. Approve an isolated hosted rehearsal separately.
- Review the proposed budgets, dependency dispositions and any narrowly scoped
  patch rehearsal. Confirm device, signing profile, resources and spend for
  signed R3 verification if authorizing it.
- Keep signed Android and iOS, hosted migration/recovery, ingress and
  operational verification, advisory acceptance, and the final production
  decision open. [Release gate register](MOBILE_RELEASE_GATE_REGISTER.md)
