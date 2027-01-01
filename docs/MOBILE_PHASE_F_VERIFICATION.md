# Phase F Settings and CSV verification

**Status** · Accepted by the owner at
`3011a01b7a04d957f7599f287355983f8acb9f9b`. The exact starting
revision is the owner-accepted `mobile-dev` commit
`fdfea859d45af5afcbb4ed8b619c0aea78c5738b`. Implementation and regression
coverage are at `833e2b684c5b49116757dd6234439ea780997648`. The published
tip including this handoff is recorded in the accompanying publication record.
[Phase E acceptance](MOBILE_PHASE_E4_VERIFICATION.md#formal-owner-acceptance)

## Architecture and authorization

The owner approved an additive migration for isolated development and a
local Samsung Dev APK signed with the existing development signer. Phase F
keeps user/session-scoped CSV drafts separate from account-lifetime outcomes.
Staging tables are unlogged and support bounded uploads. Confirmation
creates authorized classifications, transactions and the authoritative
outcome in one bounded PostgreSQL transaction. The new operation key is
stored on the device before dispatch. Ordinary record recovery keeps its
existing contract and its marker can coexist with an import marker.
[Implementation plan and file lifecycle](MOBILE_PHASE_F_PLAN.md)

## Confirmed isolated PostgreSQL evidence

The guarded runner connected to PostgreSQL 17 through loopback with verified
TLS and required rejection of untrusted CA and incorrect hostname. It
replayed committed migrations and checked draft storage persistence in the
catalog. The fresh target contained only fictional fixture data.

- The bounded primitive transaction committed 10,000 classifications of each
  kind, 10,000 transactions, and the recorded outcome. It included a
  21,128,899-byte transaction parameter and took 984 ms including checkout
  and commit on the Windows review host.
- The full authenticated staging, preview, mapping, review and confirmation
  path processed a 28,867,818-byte UTF-8 CSV in 9,634 ms on loopback. All
  10,000 rows mapped using 10,000 distinct long source labels. This is a
  development fixture measurement. Tailnet, hosted and signed-device
  performance require separate evidence.
- Guarded tests verified same-key concurrency, recorded recovery after
  transaction deletion, rejection of changed replay, durable closure, atomic
  rollback on outcome failure, valid deliberate identical imports, web
  duplicate multiplicity, classification isolation, private draft cleanup
  on setup loss and revocation, strict export selection and exact CSV text.
- The literal export leaves formula-like content unchanged. The assessment
  and possible owner-reviewed mitigation are recorded in the plan.
- The web duplicate key uses a literal `|` separator. A pipe in Source or
  Note can make two different field combinations look identical to the
  existing duplicate comparison. Native confirmation preserves that rule.

## Automated and branch evidence

| Check | Result |
| --- | --- |
| `npm test` | 359 passed. |
| `node --import tsx --test tests/*.test.cjs` from `mobile/` | 151 passed. |
| Web and mobile lint and typechecks | Passed. |
| Production-format `npm run build` | Passed against the private isolated fixture configuration. |
| Expo Android and iOS JavaScript exports | Bundles generated for both platforms. |
| Guarded `test:postgres-fixture` migration, Phase D, Phase E and Phase F runs | Passed on isolated PostgreSQL 17 with pinned TLS. |
| Local Android development build | Passed with the official verified Ninja release in a temporary build directory. No EAS build was started. |
| Connected Vercel project | The live custom Ignored Build Step returned 0 for exactly `mobile-dev` and 1 for other branches. |

Windows restarts recreated the container’s empty temporary database. The
private review fixture was restored through its original isolated bootstrap,
matching Docker labels and loopback binding, pinned TLS and migration checks.
The full fictional Insights dataset was reseeded before Settings review.

## Independent reviews

The five required specialist reviews were read-only. General found no
concrete issue on the first implementation. Money Integrity found a
time-zone propagation gap, a large classification mapping payload and a
legacy name-order mismatch. The corrections refresh the shared profile,
transfer preview-relative decision indices and match web category ordering.
Data Isolation confirmed scoped bearer, setup and ownership checks and
identified staging backup exposure and two file lifecycle gaps. Drafts now
use unlogged storage. The app sweeps private cache and uses guarded picker
cleanup. The Test Auditor identified the need for the full import API run,
canonical duplicate cases, draft lifecycle, authoritative preferences on both
clients, and independent export month assertions. Mobile UX found recovery
and focus issues in source, addressed through separate pending markers,
clear refresh actions, delayed-picker cancellation, reset scroll positions,
and results announcements.

The final Mobile UX reviewer inspected ten Samsung captures. The reviewer
verified the staged and saved zone, invalid-row and classification review,
recorded and recovered counts, December Transactions result, and Android
export options. A follow-up fixed paging and filtering that took the user
back above the column-mapping controls. The reviewer verified that fix in
source. Announcement delivery and selection-sheet focus remain source-only.

## Samsung and authenticated private web

The Samsung Galaxy A14 5G ran the locally signed `com.cashcontour.dev` APK
with the optimized Metro bundle on port 8089 over USB. Financial requests
used the private HTTPS tailnet origin. Its certificate was valid during
review and the PostgreSQL fixture connection used the pinned CA.

- The account time zone stayed at `Europe/Chisinau` after cancellation. A
  deliberate save to `Pacific/Kiritimati` updated the native days-left label
  from 1 to 0. Authenticated web showed December 31 and the same zone.
- The physical Android Documents provider opened a BOM CSV from Downloads
  with the legacy `tags` heading. The review showed two valid rows and one
  invalid date. The user flow remapped a column, restored the `tags` mapping,
  approved one category and one subcategory, and recorded two transactions
  with zero duplicates skipped. The observed tap-to-result sample was
  2.5 seconds, including Android UI snapshot time.
- The app was force-stopped after the result arrived and before local
  acknowledgment. On relaunch, **Review last import** recovered the same
  counts. **View transactions** opened December with the exact −€21.05
  expense and the fictional Source. Back returned to Settings.
- Authenticated web through the temporarily authorized routes downloaded
  December and previewed the same BOM fixture through the Windows file
  picker. Web showed three rows, two valid and one invalid, then created
  two transactions, one category and one subcategory with zero skipped.
  Transactions showed the exact €21.05 and the note containing literal
  quotes. The original Caddy rule, full fictional fixture and
  `Europe/Chisinau` were restored after the checks.
- Android saved a 220-byte December CSV to the dedicated `PhaseFExports`
  folder using the Documents provider. The original import document's
  SHA-256 matched the source fixture. The device-saved December file matched
  the authenticated web download of the same ledger snapshot byte for byte.
  The matching SHA-256 is `e1a841d7e61c3a4c21ab9d124bf5c503b34ce02ee5d1625d5980ee8515c603a1`.
  The Android share chooser received the same December filename from the
  app's private cache and was cancelled. January 2027 displayed the empty
  result without opening Android's document picker.
- At 320 dp and 130% text, Settings displayed the account time zone and
  stacked appearance controls in System dark and explicit Light. The
  physical display was restored to its original density and 100% font scale.
  The regular-size screenshots cover Settings and the native import flow.

Before-dispatch storage failure and dispatch ordering were exercised in the
native tests. The guarded database suite exercised overlapping same-key
requests, changed input, lost-response reconciliation after commit, and
closed operations. The phone verified process death after the response and
before acknowledgment. A physical mid-commit connection loss is unobserved.

## Verification limits

- Account switching, setup loss and revocation were exercised in isolated
  session and database tests. A full physical sign-out, setup handoff, second
  account switch, and theme-persistence pass remain owner checks.
- The phone verified an actual folder write, a share chooser cancellation,
  a private handoff copy, and preservation of the original imported file.
  Delivery to a receiving application, observing the 30-minute handoff
  cleanup in real time, third-party provider failures, and physical iOS
  temporary Inbox behavior remain unverified. Draft expiry and lifecycle
  rules were verified in isolated PostgreSQL.
- Physical compact evidence covers Settings. Compact CSV paging, keyboard
  focus, reduced motion and physical assistive technology remain follow-up
  checks. The Dev timing is a single sample. Hosted and signed-release
  performance, including large-file phone timing, remain release gates.

## Focused owner checklist

1. In CashContour Dev, open Settings and verify account, currency and
   appearance. Set a theme, restart, and check System follows the device.
2. Select a different time zone, cancel, then make and save a deliberate
   change. Check Settings, Dashboard, Add, Planned, Insights and export
   defaults. Check the same account on private web and restore the zone.
3. Use a fictional CSV from the device document provider. Map columns, review
   an invalid row, resolve a classification and confirm eligible rows.
   Compare the counts and imported month with Transactions.
4. Reopen after an interrupted import. Use Review last import to verify the
   recorded or closed outcome without submitting a new batch.
5. Export a selected fictional month, save or share it to a local destination,
   and compare exact CSV fields with private web. Check an empty month and
   cancel a provider action. Leave the original import and any saved export
   in the location you chose.
6. Check Back, loading and retry, appearance, and focus on regular and large
   text. Verify sign-out, then sign back into the fictional account through
   the existing Google and browser setup paths.

## Standing observations and release gates

Carry forward the [Phase D owner observations](MOBILE_PHASE_D_ACCEPTANCE.md#findings-and-outstanding-observations),
the accepted percentage presentation and E1 extreme-precision boundary, and
E4’s unobserved live midnight and deliberate network interruption checks.
Physical TalkBack and VoiceOver, signed physical iOS, optimized signed-release
timings, dependency advisories, ingress, fresh EAS archive inspection and
production release remain separate verification or authorization gates.

## Formal owner acceptance

The owner formally accepted Phase F and the consolidated native feature
parity programme (Phases A–F) on `mobile-dev` at
`3011a01b7a04d957f7599f287355983f8acb9f9b`. The owner reported that all six
focused Phase F checks passed. This is the owner result for the six checks
as a set. The independent evidence and its platform-specific limits remain
as recorded above.

All documented limitations, outstanding observations and release
verification gates carry forward. The owner subsequently approved R1 and
independently executable isolated R2 work under the amended
[Release Readiness and Hardening plan](MOBILE_RELEASE_READINESS_PLAN.md).
Signed platform and hosted qualification, and production release, retain
their separate approval requirements.
