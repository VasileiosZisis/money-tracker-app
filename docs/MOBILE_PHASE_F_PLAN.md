# Phase F Settings and CSV implementation plan

Phase F starts at the owner-accepted Phase E tip
`fdfea859d45af5afcbb4ed8b619c0aea78c5738b`. See the
[owner decision](MOBILE_PHASE_E4_VERIFICATION.md#formal-owner-acceptance).
Phase F is in development. Production release remains unauthorized.

## Settings and export

Use the existing Settings root and shared picker, appearance, sign-out and
web onboarding handoff. The time-zone editor stages a choice against the
server's account revision. A bounded account-scoped write compares that
revision while holding an account row lock. After any attempt the client
reads the authoritative profile and can check the current time zone again
after a lost response. A confirmed clock change cancels and invalidates
date-sensitive account queries. Explicit periods remain tied to user intent.

The selected-month export uses the established web serializer. The native
read validates the month, enforces bearer and setup, and returns a private
response with a predictable filename. The device uses its account-local
current month until the user chooses another month. Export copies belong in
app cache storage. A user-directed save or share owns its destination copy.

## Import feasibility and proposed contract

The existing receipt holds one record ID and retains it for the account's
lifetime. A batch needs four authoritative counts and an imported month even
after financial records change. A synthetic 10,000-row file with 120-character
Source and 500-character Note values occupies 6,590,052 UTF-8 bytes before
encoding for transport. A one-request upload cannot be assumed to fit the
[default Vercel Functions request limit](https://vercel.com/docs/functions/limitations).
The existing mobile JSON contract caps its request at 16 KiB. Web confirmation
currently issues a create query per new classification, so the existing
implementation cannot establish bounded mobile transaction duration at this
scale.

The owner approved an additive migration for isolated development fixtures.
Use scoped, expiring draft chunks for bounded transfers and a durable batch
outcome scoped by account and operation UUID. Preserve existing receipts and
API contracts. Keep staged financial content separate from account-lifetime
outcome data. Apply the migration only to authorized isolated fixtures.

Drafts use unlogged tables so their CSV contents stay out of write-ahead logs
and hosted point-in-time history. A database restart or scale-to-zero can
discard a draft. The user can select the file again after checking any pending
confirmation. The outcome and committed transactions remain durable.
[Neon PostgreSQL compatibility](https://neon.com/docs/reference/compatibility#unlogged-tables)
Any future logical backup or fixture export must exclude both staging tables.

Preview and mapping are read-only with respect to the ledger. Reuse the web
parser, column detection, normalization, row validation and confirmation
rules. Bind the selected columns and classification state to the final review.
Use a new UUID for a deliberately new import. Store only operation identity
and required recovery metadata on the device before dispatch. Recovery seals
an absent operation against delayed dispatch or returns the committed result.
The normalized request binding distinguishes equal retries and changed input.

Advance confirmation only after guarded PostgreSQL feasibility measurements
of set-based classification and transaction creation, duplicate counting,
and the durable outcome in one transaction. Exercise a 10,000-row high-byte
case and the worst case of distinct classifications. The existing executor
allows 1.5 seconds for locks, 3 seconds per statement, and 5 seconds for the
execution phase. A closed operation, rollback, or busy executor must preserve
the underlying correctness guarantees. Record measurements and assumptions
with the verification evidence.

## Private files

Use private cache for app-managed import and export copies. An operation owns
its artifacts and cleans them up on replacement, cancel, account boundary and
recoverable provider error. Sweep abandoned copies after process restart.
Allow the platform reader to finish consuming an export and test that behavior
on the supported document provider. Exclude original documents and user-owned
destination copies from cleanup. Keep payloads, notes and filenames out of
diagnostic logging, telemetry and publicly accessible storage.

## CSV spreadsheet behavior

Web and native preserve literal text. The existing serializer escapes CSV
delimiters, quotes and line breaks. It emits formula-like prefixes literally,
including `=`, `+`, `-`, `@`, and relevant leading whitespace or control
characters. A spreadsheet can interpret such a field as a formula when it
opens a CSV. The guarded tests verify literal bytes and CSV parsing. They
do not establish how any individual spreadsheet application interprets them.

For owner review, consider a separately labeled spreadsheet-safe export that
neutralizes formula-like fields for the chosen spreadsheet applications.
Keep the current literal CSV available for lossless transfer and re-import.
Phase F retains the established serializer and imported text handling.
