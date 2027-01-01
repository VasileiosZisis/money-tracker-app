# Initial Release Readiness and Hardening checkpoint

**Recommendation · HOLD for release.** This is the owner review of R1
and authorized isolated R2 work. Phases A–F were accepted at
`3011a01b7a04d957f7599f287355983f8acb9f9b` on `mobile-dev`. The branch
publication record accompanying this report gives the exact published tip.
[Formal acceptance](MOBILE_PHASE_F_VERIFICATION.md#formal-owner-acceptance) ·
[Approved readiness plan](MOBILE_RELEASE_READINESS_PLAN.md) ·
[Release-gate register](MOBILE_RELEASE_GATE_REGISTER.md)

The owner accepted this checkpoint at `7ef55996e66d976f15d8709f9d097866cc668c47`
and authorized the export warning, isolated R2 completion and preparation for
R3. The next checkpoint records that work and its open gates.
[R2 completion and R3 preparation](MOBILE_RELEASE_READINESS_R2.md)

## 1. Changes and regression evidence

Web and native now use a tuple with field boundaries for the duplicate
comparison. Web uses a JSON array in memory. PostgreSQL uses a JSON array
converted to text with the deterministic `C` collation for its local
comparison. Both preserve the same fields, two-decimal amount, optional
field behavior, scoped inclusive preview cutoff and multiplicity. Request
binding, durable operation identity, receipt format and write order use
the existing contract. This change requires no new package or migration.

- A fresh isolated run against the exact accepted source failed the new
  literal field assertion. The accepted comparator skipped a distinct
  pipe-containing row and kept the genuinely matching row instead. The
  candidate retained both legitimate distinct rows and skipped only exact
  matches in the window. It preserved quoted multiline values, Unicode
  distinctions, empty/null normalization and exact €12.30 amounts.
- The candidate passed the same regression through both authenticated
  transport boundaries. Concurrent web and native confirmations serialize
  on the same per-account transaction lock. Explicitly started imports
  remain subject to the existing comparison window and multiplicity.
- A controlled error after PostgreSQL acknowledged commit withheld the
  successful confirmation response. Same-key reconciliation and replay
  returned the durable outcome and one batch. The suite also exercised
  concurrent same-key submissions, changed-input rejection, safe closure,
  isolated ownership, atomic rollback after outcome write failure and
  recovery after transaction deletion.
- A native regression simulates a rollback that loses the recovery route.
  The Phase F client keeps the original marker through restart and blocks
  a different confirmation. Recovery succeeds when the route is restored.
  This is an application-state test, independent of signed device behavior.

| Automated check | Result |
| --- | --- |
| `npm test` | 359 passed. |
| Native `node --import tsx --test tests/*.test.cjs` | 152 passed. |
| Web and native lint and typechecks | Passed. |
| Isolated production-format `npm run build` | Passed. |
| Local Expo Android and iOS JavaScript exports | Passed. |
| Guarded PostgreSQL fresh migration, pre-mobile web suite, mobile infrastructure and Phases B–F | Passed with pinned TLS, untrusted-CA rejection and hostname mismatch rejection. |

Two pre-existing fixture issues were corrected. The mobile reset now
includes the Phase F staging tables in its explicit foreign-key truncation
set. Phase C applies the same fixed December instant to read and write
clock queries after the host crossed into January. Those corrections are
confined to fixtures.

On the existing Samsung Dev client, Android's Documents provider previewed
the 108-byte fictional file as one valid row. After preview, a scoped
fixture inserted €12.30 with Source `R1 Pine|North` and Note `Desk`. The app
confirmed the distinct €12.30 row with Source `R1 Pine` and Note
`North|Desk`, reporting one imported and zero skipped. A structured
database read confirmed both pairs. The 5.1-second tap-through-observation
sample includes Android hierarchy capture overhead. It is not a
signed-release benchmark.
After a forced app restart before local acknowledgment, **Review last
import** recovered the same result and March 2026 destination. The
synthetic rows and classification were removed from the review fixture.
The existing private route allowlist was verified.

## 2. Spreadsheet assessment and owner decision

**Recommendation.** Keep lossless CSV as the default. Review a visible
formula and conversion warning for web and native. Defer the additional
viewing format until the supported application and save/reopen matrix
passes. The accompanying interactive review shows the proposed choices,
warning placement, download and native handoff. It creates no exports.

| Viewer and method | Confirmed fictional evidence |
| --- | --- |
| LibreOffice Calc 26.2.1.2, build 2 | Headless UTF-8 comma CSV filter, en-US. Formula-enabled import evaluated the harmless arithmetic, including with fully quoted fields. It converted a zero-padded identifier and a long identifier to numbers, parsed a date-like identifier as a date and retained the Unicode sample. Importing all columns as text preserved the literals initially. Saving that sheet as CSV and reopening it in formula-enabled mode restored interpretation. |
| Google Sheets, hosted Drive CSV conversion, en-GB | Native cell metadata showed that bare, space-prefixed and tab-prefixed arithmetic in the lossless fixture became formulas. The date became a date serial. The underlying amount retained the submitted value but the displayed value rounded to a whole-number representation for the large sample. One zero-padded identifier lost its zeros. The quoted comma, escaped quotes, line break and multilingual text remained intact. The long identifier remained text in this conversion. |
| Google Sheets, candidate prefixes | An apostrophe prefix caused the tested formula-like fields to be stored as text on initial conversion. Sheets stripped the prefix. Tab prefix left visible leading text or converted numeric-looking text. These observations apply to the connector conversion settings. |
| Google Sheets, saved CSV reopened | Downloaded the apostrophe trial to CSV from the authenticated Sheets web app and reopened it through the same en-GB conversion. The three arithmetic samples became formulas again. The original amount of `999999999999.99` was exported as `1000000000000` and re-imported with that rounded numeric value. |
| Microsoft Excel | The local Excel desktop executable was unavailable. The official open-file and import documentation identifies type-conversion choices. Excel behavior remains unverified on this fixture. |

The Calc trial included plain first open, explicit text import, quoted text,
apostrophe and tab-prefix prototypes, saving and reopening. The hosted
conversion trial was limited to the fictional sheets in the existing Drive
account. Prefixes affect literal representation or can disappear during
viewer save/export. There is no documented support claim for a new format.
For the lossless UI, proposed warning copy is **“Spreadsheet apps may treat
some text as formulas or change dates, amounts and identifiers.”** The current
download bytes and routes remain as accepted.

Approval options include a warning-only change, a separately labeled CSV
after a larger viewer matrix, or a separately scoped typed spreadsheet export.
The first requires no new file format or dependency. The second requires
more verification and could change displayed text. A typed format could
preserve text cell types more directly but introduces a new format and its
dependency, precision and Sheets/Excel/Calc checks. No new hosted cost is
expected for the warning-only option. Device access and any viewer licensing
for the other options are unconfirmed.
[Calc filter settings](https://help.libreoffice.org/latest/en-US/text/shared/guide/csv_params.html) ·
[Excel text and number conversions](https://support.microsoft.com/en-us/excel/keeping-leading-zeros-and-large-numbers) ·
[OWASP CSV guidance](https://community.owasp.org/attacks/CSV_Injection)

## 3. Local performance and proposed budgets

Windows host with Intel Core i5-13400F, Node 24.15.0 and local PostgreSQL 17
over verified loopback TLS. The measured route path includes chunk upload,
preview, mapping, review and confirmation inside the guarded harness.

| Sample | Full database executor | Complete local API path |
| --- | ---: | ---: |
| Phase F verification | 984 ms | 9,634 ms |
| R1 repeat on accepted source | 983 ms | 9,593 ms |
| R1 candidate run 1 | 1,163 ms | 11,018 ms |
| R1 candidate run 2 | 977 ms | 10,579 ms |

The primitive used 21,128,899 transaction parameter bytes with 10,000
categories and 10,000 subcategories. The authenticated flow processed
28,867,818 CSV bytes. These samples do not establish p95 or signed-device
or hosted limits. The longer candidate route samples warrant a controlled
paired run. The existing executor and request limits remain the hard bounds.

Propose 30 paired runs per applicable representative hot path, with cold
start and Neon wake tracked separately. Investigate p95 regression above
20% against the matched control. Require no lost/duplicated writes, no
timeouts under the approved workload, and review sample strata before
adopting absolute device and hosted targets. Propose a migration rehearsal
starting budget of a 1.5-second lock wait and a 30-second DDL statement limit
for this additive migration. Validate those figures against the actual hosted
role, traffic and schema before approval. The existing import statement
limits stay independent. Aim to preserve all committed receipts through code
rollback and use a rehearsed isolated restore before proposing a live
recovery objective. Propose 30 minutes for closely supervised rollout
verification and observation through one hourly maintenance cycle, with
release and database operators named before the run.

## 4. Dependency and security findings

The npm registry audit of the accepted lockfiles reported 14 web findings
(8 high, 5 moderate, 1 low) and 27 native findings (23 high, 4 moderate),
including parent packages listed because of affected transitive paths.
No critical finding was returned. Severity counts describe the audit output
and do not assert application reachability.

| Dependency path | Initial disposition |
| --- | --- |
| Web Prisma CLI/config → Effect and MySQL tooling | The production app targets PostgreSQL. The audit suggests a Prisma major change. Investigate a supported patch or risk disposition with migrate, generate, build and restore evidence before changing the lockfile. |
| Web shadcn/tooling → Zod 3 and minimatch, plus tooling dependencies | Verify that production input paths use the direct Zod 4 package and map the reachable tooling paths. Prefer supported parent updates with component generation and build checks. |
| Native Expo, React Native development/build tooling → cross-spawn, minimatch, node-forge, ws, js-yaml | The audit proposes an Expo major downgrade for some paths. Keep the Expo-supported SDK line and inspect patch-level parent updates, supported overrides and archive/build provenance before choosing remediation. |
| Native react-native-svg → css-select/css-what/domutils and React Native → virtualized lists | Review runtime reachability separately. Existing SVG primitives are app-defined. The SVG downgrade crosses the selected compatibility line. Check the Expo-compatible path to React Native 0.88.2 and a supported SVG chain before requesting a lockfile change. |

No material dependency change is included in this checkpoint. The raw
audit reports accompany the local evidence. Registry metadata confirmed
that React Native 0.88.2 exists and shadcn 4.24.1 declares Zod 4 and
ts-morph 28 ranges. React Native still needs Expo SDK alignment and native
regressions. React Native SVG 15.16.2 still declares the css-select 5
range. The Prisma audit points to 8.0.2 while the prior stable tag still
points to the installed 7.10.1. These are investigation results, with no
patch or reachability disposition inferred solely from available versions.
[Web dependency advisory record](DEPLOYMENT.md#web-dependency-advisory-exposure) ·
[Native advisory record](MOBILE_DEPENDENCY_ADVISORIES.md)

## 5. Migration and rollback

The local candidate exercises prior-schema web operations and the expanded
schema through guarded route and database tests. The release matrix remains
open for previous production and signed exact candidate binaries on the
separately approved hosted configuration.

On a pinned PostgreSQL 17 fixture, locked Prisma 7.10.1 applied the 13
pre-F migrations, preserved a seeded ledger row, then applied the single
Phase F migration and reported 14 successful migrations. The measured
upgrade took 1,366 ms including CLI startup. A logical dump excluding
unlogged data restored in 156 ms to a separate disposable database in the
same local cluster. The exact €123,456,789,012.34 amount, recorded and
closed outcomes, constraints and cleanup triggers survived. Staging
tables were present and empty. These measurements do not establish hosted
PITR, production lock effects, or live recovery objectives.

| Transition | Checkpoint evidence and boundary |
| --- | --- |
| Accepted Phase F backend and client on expanded fixture | The automated accepted-code baseline passed its Phase F suite. The new exact-field regression failed under the legacy comparison as expected. |
| Candidate backend on previous web/pilot-era schema | Existing web operation contracts passed on the guarded web-stage fixture. The Phase F import endpoint requires the expanded schema. Deployment must apply the separately approved migration before enabling code that needs it. |
| Candidate backend on expanded schema | Full isolated R1 Phase F transport/recovery and web/native collision tests passed. |
| Candidate to accepted Phase F backend | Local processes loaded the exact accepted code and the candidate against one isolated expanded database. The candidate confirmed an accepted-backend draft. The accepted backend recovered and replayed the recorded result, rejected changed input and closed a pending candidate operation, which the candidate could no longer commit. The previous backend reproduced a false skip when it executed a distinct pending confirmation. The candidate honored that recorded legacy result. Hosted rollback remains open. |
| Candidate to pre-F backend or native binary | Native test shows an absent recovery route keeps the pending identity on the Phase F client. Source review found a pre-F client can discard the pending marker if it is installed over a client sharing the same credential store. Signed downgrade and hosted disablement are unverified. |

Recommend pausing CSV confirmation during rollback while preserving a
reconcile-compatible path and retaining Phase F or newer clients until
pending operations are recorded or closed. Rehearse exact old and new
artifacts, including endpoint absence, before any rollout. The alternative
is a forward repair while temporarily holding CSV writes. An unqualified
rollback that restores the legacy comparison or drops pending identity
can change counts or make a new confirmation appear safe. Rehearsal needs
the approved isolated backend, signed devices when applicable and an
operator-approved recovery strategy.

## 6. Independent review and next decisions

| Reviewer | Result |
| --- | --- |
| General | No remaining product defect in the equality change. Confirmed web and native use the same per-user transaction lock for the overlap check. |
| Money Integrity | Checked exact Decimal, cutoff, field scope and multiplicity. The fixture order was corrected so the legacy false match would fail an exact field assertion. |
| Data Isolation | Confirmed ownership, unchanged binding and atomic receipts. Recorded the pre-F native downgrade hazard and requirements for a restore that preserves staging definitions while excluding staging rows. |
| Test Auditor | Confirmed meaningful collision, same-key, overlap and commit response loss coverage. Recommended additional explicit cross-account duplicate matching evidence if this query is changed again. Existing protected route and ownership cases passed. |
| Mobile UX | Reviewed unchanged native source and prior physical captures. The interactive proposal now avoids implying verified viewer support and shows Android Save and Share separately from iOS Save to Files. Physical accessibility remains a release gate. |

Owner decisions remain the warning/product behavior, compatible dependency
changes or individual risk dispositions, validation budgets and resource
approvals, exact rollback/disablement strategy, then permission for signed
platform and protected hosted qualification. Use existing devices and
permitted local tools where possible. Any needed Apple provisioning, new
service capacity or paid build needs an explicit price or quota confirmation
before proceeding. Release qualification, production actions and public
availability require the separate approvals in the plan.

## 7. Candidate provenance

The GitHub publication record pins the source and final branch tip. Local
web build ID was `AhlHjhetO2rTaS4RifOz-`. Runtime evidence used a loopback
Next.js build behind the existing tailnet-only review origin, isolated
PostgreSQL 17 and ordinary private Google authorization. There is no
qualified hosted backend or signed release candidate in this packet.

| Local artifact or input | SHA-256 |
| --- | --- |
| Web `package-lock.json` | `e1538b8b1c9013b00dd7c3b13653ef510f3153c808e15902111f57fbe7665743` |
| Native `mobile/package-lock.json` | `8937eac0cb82a305996a7464f762373daf5fa70d53315054f99b8838b9c08fb9` |
| Prisma schema | `9267f1e0611300a1da96a6114dc9bea233da33dde1be0a167bdf59b63e089da0` |
| Phase F migration | `9e8c1ab34745536570dc100c6e1d033b9cee63163206310902431e778ab9ea34` |
| Android JavaScript export | `975ae05e0ebc8fb29e54f348f71164b31ee4ea91a87d2152ab1ae111f85389d3` |
| iOS JavaScript export | `8476cc11789b76e7793f5e874890c452a061356278692b34ef0c5f7e1da856b5` |
| Installed `com.cashcontour.dev` Phase F Dev APK | `ceb6301f452023a8a391bc343038e57da2fa8d3c735c3cfd2eab0772a8838157` |
| Dev APK public signing certificate | `7f4f95b60ff4de53e53f14ee6c2ce582fa62d5e1b7476fbc43fa7e00106d5436` |

The Dev APK checksum matched the installed base APK on the Samsung Galaxy
A14 5G, Android 15 (API 35). It used the existing optimized development
bundle over USB port 8089. The Expo exports represent JavaScript artifacts.
The installed production APK and production resources were outside this
checkpoint.
