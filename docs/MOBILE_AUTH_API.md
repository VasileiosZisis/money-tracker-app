# Versioned mobile authentication API

The mobile API implements four authentication handlers, an account read,
financial reads, and transaction and classification writes using the same bearer
guard. The API is disabled by default. Only the exact server-side
value `true` for `MOBILE_AUTH_API_ENABLED` enables it. Leave it unset or set
it to `false` in automatic Vercel previews and any environment that has yet
to meet the enablement gates. The flag is resolved per request before
parsing, source identification or downstream work. It also protects the
bearer guard. The approved owner-only Production deployment is enabled.
Existing web sign-in continues through NextAuth.
[Production acceptance](DEPLOYMENT.md#december-6-2026-acceptance)

## HTTP contract

Send POST requests with no query parameters and an `application/json` body.
An optional UTF-8 charset and identity content encoding are supported.
Application responses carry `Cache-Control: private, no-store` and a new
server-generated `X-Request-Id`. The API ignores incoming correlation IDs.
Success uses `{data: ...}`. Failures use
`{error: {code, message, requestId}}` with static messages. Financial
validation can include safe `fieldErrors`. Logout success has no body.
The routes use `force-dynamic`. Explicit OPTIONS rejection returns the
application envelope and `Allow: POST` without CORS. Next.js supplies the
other unsupported-method responses. Unsupported methods are rejected
regardless of the flag. Task 5E must check their deployed headers and
confirm they reach none of the auth services.
[Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)

| Path under `/api/v1/auth/` | Request | Success |
| --- | --- | --- |
| `google/challenge` | `{}` | `200` with `challengeId`, `nonce`, and `expiresAt` |
| `google/exchange` | `{challengeId, idToken}` | `200` with `accessToken`, `accessTokenExpiresAt`, `refreshToken`, and `refreshTokenExpiresAt` |
| `refresh` | `{refreshToken}` | `200` with the same token contract as exchange |
| `logout` | `{refreshToken}` | `204` for committed revocation or an already terminal or absent session |

Expiry strings are ISO 8601 UTC. The parser enforces 16 KiB on declared and
received byte counts, cancels an oversized stream, and rejects invalid
lengths, mismatches, invalid UTF-8, malformed JSON and unsupported
representations. It rejects repeated member names in every JSON object,
including escaped spellings of the same name and objects nested in arrays.
Authentication schemas accept empty objects or string-valued fields and
reject unknown keys. Credential values are used
exactly as supplied. The Google token length bound still applies, along with
the overall JSON byte limit.

| HTTP status and code | Condition |
| --- | --- |
| `400 INVALID_REQUEST` | Malformed JSON, structure, query or length, or a malformed logout credential |
| `401 GOOGLE_AUTH_FAILED` | Invalid proof, nonce, or invalid, expired or consumed challenge |
| `401 UNAUTHENTICATED` | Invalid bearer or refresh credential, including wrong-purpose credentials and refresh replay |
| `403 WEB_ACCOUNT_REQUIRED` | Verified Google identity has no existing linked account, after challenge consumption commits |
| `413 REQUEST_TOO_LARGE` | Declared or actual body exceeds 16 KiB |
| `415 UNSUPPORTED_MEDIA_TYPE` | Unsupported media type, charset, or content encoding |
| `429 RATE_LIMITED` | Source, challenge, or session limit reached, with a positive `Retry-After` |
| `500 INTERNAL_ERROR` | Required server configuration is invalid or the verifier encounters an unexpected internal failure |
| `503 TEMPORARILY_UNAVAILABLE` | API disabled, trusted source unavailable, PostgreSQL or Google unavailable, or rate-limit capacity exhausted. Capacity exhaustion sends `Retry-After: 5`. |

The bearer guard authorizes one canonical access token under the
case-insensitive Bearer scheme and returns only the trusted user and session
IDs plus a request ID. A failed authentication carries
`WWW-Authenticate: Bearer`; service errors use the infrastructure status.
The guard reads PostgreSQL anew for each token and has no web cookie
fallback. `GET /api/v1/me` uses that identity to read currency, the confirmed
time zone, the persisted setup flag, the derived setup status and the
account-local date and month when a valid zone is available. It accepts no
query parameters, excludes IDs and personal identifiers from the response,
and is available before setup. Web layouts and CSV import share the setup
decision. Financial mobile routes independently enforce completed setup.
The guard rejects
combined credentials visible in the Web Request. Node's HTTP adapter can
discard a repeated Authorization field before Next.js constructs that
Request. Before making a protected route available to devices, verify that the approved ingress
rejects duplicate field lines or preserves their ambiguity for the guard.
[Node.js HTTP header normalization](https://nodejs.org/api/http.html#messageheaders)

### Financial reads

These GET routes use the bearer identity and require completed setup. They
return the same private, no-store envelope as the account read.

| Route | Query | Result |
| --- | --- | --- |
| `/api/v1/dashboard` | None | Account-local date and month, currency, and whole-month actual income, expense, and net left. |
| `/api/v1/categories` | Optional `type` and `includeArchived=true\|false` | Owned category and subcategory references. Archived categories are omitted by default. |
| `/api/v1/transactions` | Optional `month`, `type`, `categoryId`, `subcategoryId`, `limit`, and `cursor` | Owned history including archived labels. Pages sort by date, creation time, and ID, all descending. |

Amounts are two-place Decimal strings. Dashboard totals come from recorded
transactions across the whole local month. Transaction pages default to the
current local month and 25 rows, with a maximum of 100. Continue with the
returned month, the same filters and limit, and the returned cursor.

The cursor is signed and bound to the account, month, filters, and limit.
Supply a stable, independent `MOBILE_TRANSACTION_CURSOR_SECRET` of 32 random
bytes encoded as unpadded base64url across isolated server instances. A key
change invalidates existing cursors. Incomplete setup returns
`403 SETUP_REQUIRED`. Invalid filter values return `422 VALIDATION_FAILED`, and
invalid or mismatched continuations return `400 INVALID_CURSOR`. Category
and subcategory errors do not disclose whether an ID belongs to another account.

### Transaction creation and reconciliation

`POST /api/v1/transactions` accepts a JSON transaction and a single UUIDv4
`Idempotency-Key`. Both expense and income use the web date, classification,
and optional text rules. Send amounts as plain decimal strings with one or
two fractional digits when needed and a maximum of `999999999999.99`.
The API trims optional Source and Note. It accepts null or omitted optional
fields. Creation and matching replays return `201 {data: {id}}`.

The additive `MobileWriteReceipt` migration keys receipts by authenticated
user, operation, and UUID. The mobile PostgreSQL executor reserves the scope
with a transaction-scoped lock, rechecks bearer and setup, then checks the
receipt before checking mutable classifications. The transaction and its
receipt commit together. The receipt contains a SHA-256 digest of normalized
values and the result ID, with account-lifetime retention independent of the
transaction row. A different payload under the same key returns
`409 IDEMPOTENCY_CONFLICT`. A successful write acknowledges its commit even
if web revalidation later fails.

After an interrupted save, the app offers a same-key retry while it still
holds the original draft in memory. Otherwise, the user reviews the affected
month in Transactions and confirms the previous save. That confirmation calls
`POST /api/v1/transactions/reconcile` with an empty JSON object and the original
key. A committed receipt returns `200 {data: {status: "recorded", id}}`.
If there is no committed receipt, the same lock closes the key and returns
`200 {data: {status: "closed"}}`. Closing the key prevents a delayed request
from creating the previous expense. It does not create a transaction.
Both write handlers use the authenticated account rate limit.

### Phase B transaction and classification records

These additive paths preserve the installed app's existing history,
category-reference, creation, and transaction-reconciliation envelopes. Detail
reads have no query or body. Every mutation takes a JSON object and one UUIDv4
`Idempotency-Key`. Optional transaction fields use the same trimming, limits
and null handling as creation. Write successes use `{data: {id}}`.

| Method and path under `/api/v1` | Request | Result |
| --- | --- | --- |
| `GET /transactions/{id}` | None | `200` with the history row fields, `revision`, `deletionRevision`, and `planned` occurrences. |
| `PATCH /transactions/{id}` | `{revision, transaction}` | `200` with the updated transaction ID. Transaction contains `type`, `amount`, `localDate`, `categoryId`, and optional `subcategoryId`, `source`, and `note`. |
| `DELETE /transactions/{id}` | `{revision}` using the detail's `deletionRevision` | `200` with the deleted transaction ID, including successful matching replays. |
| `GET /categories/{id}` | None | `200` with ID, name, type, archive state, subcategory IDs and names, and `revision`. |
| `POST /categories` | `{name, type, subcategoryNames?}` | `201` with the new category ID. |
| `PATCH /categories/{id}` | `{revision, name?, renamed, added, removed}` | `200` with the category ID. `renamed` contains `{id, name}` pairs, `added` contains names, and `removed` contains IDs. Send empty arrays for unused changes. |
| `POST /categories/{id}/lifecycle` | `{revision, archived}` | `200` with the category ID. `archived` is a boolean. |
| `POST /finance/reconcile` | `{operation}` with the original idempotency key | `200` with `{status: "recorded", id}` or `{status: "closed"}` in the data envelope. |

Every listed route requires a verified bearer and completed setup. Missing
or unowned record IDs return `404 RECORD_NOT_FOUND`. Invalid fields or
relationships return `422 VALIDATION_FAILED`, including transaction fields
inside `transaction`. Stale revisions return `409 STALE_RECORD`. The client
must reload authoritative state and let the user review their draft before
writing against a new revision. Version values are opaque, lowercase 64-digit
hex strings. They are scoped to one record and purpose. A transaction revision
includes the saved fields and update time. The deletion revision also includes
planned occurrence context. Each `planned` entry contains `id`, `type`
(`BILL` or `INCOME`), template `name`, occurrence `month`, and
`paymentSource` (`GENERATED`, `LINKED`, or null for a legacy occurrence with
no source). Associated transactions retain their financial type. Deleting the
transaction clears the occurrence through the existing cascade, leaving the
plan template and receipts intact.

Category revisions include the name, type, archive state and all subcategory
IDs, names and update times. A category change can atomically rename or exchange
names, add subcategories, and remove existing ones. Removing a subcategory
clears the assignment on existing transactions and plans through the existing
foreign key. Retained subcategory IDs and historical category relationships
are preserved. Scope and normalized uniqueness are checked under the write lock.

The reconciliation operations are `transaction.update`, `transaction.delete`,
`category.create`, `category.update`, and `category.lifecycle`. Creation
keeps `transaction.create` and its original reconciliation endpoint. New
writes hash the fixed operation's normalized values and include its target ID
and expected revision where applicable. Money is hashed as two-decimal text,
optional text is normalized, and category patch collections have deterministic
ordering. A patch retains the submitted spelling of names being edited in its
identity so the exact legacy spelling can remain unchanged. A replay returns
the original result across later edits, archive
changes or deletion. A changed payload or closed key returns
`409 IDEMPOTENCY_CONFLICT`. A reconciliation transaction sees a committed
operation or seals the original key against delayed submission. The receipt's
historical `transactionId` column stores the result ID within each operation
namespace and has no financial-record foreign key. Transaction creation always
retains its original transaction ID. Account-lifetime retention and existing
receipt storage require no schema change.

After an unknown outcome the native app blocks replacement, permits only an
explicit same-input retry while it has that request in memory, and offers
reconciliation. New updates and classification operations persist only the
operation and UUID with the existing secure device-only credential. Losing
setup clears the in-memory request while retaining the marker. Completed writes
invalidate account-scoped financial queries and revalidate affected web
workspaces. Finance mutations share an account lock across web, native,
import, starter classifications and planned occurrence writes. The existing
bounded mobile transaction executor owns bearer/setup rechecks, record changes
and receipt commits.

### Phase C Dashboard and balance adjustments

`GET /api/v1/dashboard` remains the installed client's current-month actuals
contract. The additive routes below use the same verified bearer, setup,
private ingress, and private no-store rules.

| Route | Request and result |
| --- | --- |
| `GET /api/v1/dashboard/month` | Optional `month=YYYY-MM` defaults to the current account-local month. Returns the requested and resolved month, local date, currency, month relation, whole-month actuals, exact daily cashflow, ranked expense shares, forecast and confidence, pace, realization, attention, unhandled plans, and the five most recent transactions. |
| `GET /api/v1/dashboard/balance` | Accepts the web's `balanceRange`, `balanceMode`, `balanceStart`, and `balanceEnd` settings. Returns requested fields, resolved selection and period, earliest activity, most recent completed month, range activity flag, distinct empty reasons, and exact ending, starting, net-change and inspection values. Invalid custom bounds return the actionable validation message and normalize to All time. |
| `GET /api/v1/balance-adjustments` | No query parameters. Returns owned adjustment rows with exact positive amount, effective month, optional note, timestamps, and opaque edit/delete revision. |
| `POST /api/v1/balance-adjustments` | Strict JSON `{ amount, effectiveMonth, note? }` and a UUIDv4 `Idempotency-Key`. Returns `201` with `{ id }` when the operation committed or the same key replays. |
| `PATCH /api/v1/balance-adjustments/:id` | Strict JSON `{ revision, adjustment: { amount, effectiveMonth, note? } }` and the same key rules. Returns `200` with `{ id }`. |
| `DELETE /api/v1/balance-adjustments/:id` | Strict JSON `{ revision }` and the same key rules. Returns `200` with `{ id }`. |

Amounts are fixed two-decimal strings, without an individual-record maximum
on aggregates. Pace retains four decimals and percentage shares retain one.
Current-month expense inspection returns null after the account-local day.
The income line includes recorded future dates within the current month.
For a future selected month the chart is zero while whole-month recorded totals
can include future-dated transactions. Forecast actual inputs retain their
separate so-far rules. Planned counts, Passed statuses and realization come
from the shared server calculations. The native month read omits link
candidates and plan mutations.

Each period read uses a single PostgreSQL statement snapshot with scoped
category, subcategory, plan, occurrence, and linked-transaction joins. The
bounded executor revalidates the session and setup and derives the local
reference date from the locked account time zone and database clock. The web
uses the same statements and calculation helpers. The independent periods can
refresh separately. Valid ranges without in-period activity retain the earlier
balance, and unavailable history remains separate.

The Transactions list accepts `withoutSubcategory=true` to match records
whose subcategory is absent. It is mutually exclusive with `subcategoryId`
and can be combined with category, type, and month. New cursors are bound
to that filter. Existing cursor signatures remain valid when the flag is
absent. An unavailable related classification is redacted without making
it a match for the null filter.

Writes reuse the account finance lock, server-owned date check, record
revision, and durable operation registry. Stale revisions return
`STALE_RECORD`. Missing or foreign IDs return `RECORD_NOT_FOUND`.
Invalid values return `VALIDATION_FAILED`, including current and future
effective months. A valid adjustment is positive, up to 12 integer digits
and two decimal places. Notes are limited to 500 characters. Adjustment
mutations affect only Total Balance.

The existing `POST /api/v1/finance/reconcile` accepts the new operation
values `adjustment.create`, `adjustment.update`, and `adjustment.delete`.
Record and receipt commit atomically. The original receipt replays even if
the record later changes or is deleted. Reconciliation of an uncommitted key
closes that key before a replacement can be sent. The native SecureStore
marker keeps only operation and key alongside the session credential.
The exact in-memory input can retry under that key. Previous receipt namespaces
and hashes retain their existing contract.

### Phase D Planned

Phase D adds bearer-protected `GET /api/v1/planned` and
`POST /api/v1/planned`. The same setup, write-rate limits, bounded transaction
executor and account lock apply. The existing production-client routes and
receipt operations retain their original contracts.

| GET query | Result |
| --- | --- |
| `view=monthly&month=YYYY-MM` | `{ currency, month, pendingBills, pendingIncome, items, nextPage }`. Optional `type=BILL\|INCOME`, `showHandled=false`, and zero-based `page`. Defaults to the account-local current month with handled items visible. |
| `view=monthly&type=BILL\|INCOME&id=…&month=YYYY-MM` | `{ currency, item }` with the current template, scheduled and default actual dates, status, occurrence origin, linked/generated actual when available, eligibility and `monthRevision`. |
| `view=templates` | `{ currency, items, nextPage }`. Optional `type`, `active=true\|false` and `page`. Include `type` and `id` to read one template. Each item has `revision`, `lifecycleRevision` and `occurrenceCount`. |
| `view=candidates&type=…&id=…&month=…&revision=…` | `{ currency, items, nextCursor }`. Send `monthRevision` as `revision`. Continue with the returned `cursor` under the same plan and month. Each candidate has its own `revision` and the three descriptive matching hints. |

Monthly and template list continuations send the first response’s
`snapshotRevision` as `snapshot` along with the next `page`. A changed list
returns `STALE_RECORD` so clients can restart from the first page.
Monthly pending totals share the item snapshot and are independent of type,
visibility and page. Completed months have zero pending reserves and income.
An active historical unhandled plan displays Passed. An existing handled
occurrence can appear for an inactive template. Amounts are exact decimal
strings. The recurring amount is the template's current amount. A handled
actual amount comes from its real transaction.

POST sends one command with the existing `Idempotency-Key` header and a
`type` of `BILL` or `INCOME`. Each command returns `{ id }` in the standard
success envelope. Creation returns 201, and other commands return 200. The ID
identifies the resulting template or monthly occurrence. Undo returns the ID
of the occurrence that was removed.

| `operation` | Additional fields |
| --- | --- |
| `plan.create` | `input` |
| `plan.update` | `id`, template `revision`, `input` |
| `plan.lifecycle` | `id`, `lifecycleRevision` sent as `revision`, `active` |
| `plan.delete` | `id`, `lifecycleRevision` sent as `revision` |
| `plan.generate` | `id`, `month`, `monthRevision` sent as `revision`, `amount`, `localDate`, optional `note` |
| `plan.link` | `id`, `month`, `monthRevision` sent as `revision`, `transactionId`, `candidateRevision` |
| `plan.skip`, `plan.undo` | `id`, `month`, `monthRevision` sent as `revision` |

`input` has `name`, exact string `amount`, integer `day` (1…28),
`categoryId`, and optional `subcategoryId`, `source` and `note`. The
maximum amount is `999999999999.99`. The actual date must fall inside the
selected month. The established web workflow permits historical and future
handling. Generation inherits classification and Source, and uses the
occurrence Note when supplied or the recurring Note otherwise. Link changes
monthly handling without changing actuals. Template deletion cascades to its
occurrences while preserving generated and linked actual transactions.

Changed revisions return `STALE_RECORD`. Reconciliation uses
`POST /api/v1/finance/reconcile` with the same operation and key. Successful
receipts survive later record edits or removal. Closing an unresolved key
rejects later submissions under that key. The secure account session envelope
records the normalized plan command before dispatch, and a pending operation
blocks other financial submissions until an exact same-key retry or explicit
reconciliation resolves it.

### Phase E1 Insights

`GET /api/v1/insights` returns the seven historical analyses from the same
server reader and builders used by the authenticated web Insights page. Use
the existing bearer, owner, completed-setup, private-cache and bounded read
rules. The native Insights screen continues to hand off to the web in E1.

| Optional query parameter | Values and normalization |
| --- | --- |
| `period` | `3`, `6`, `12`, default `6` completed months. |
| `categoryId` | Bounded record ID. A well-formed ID outside the account's expense categories is equivalent to no selection. |
| `changeWindow` | `1`, `3`, `6`. The server chooses from eligible windows with the default of 3 and the existing fallback to 1. |
| `changeMonth` | `YYYY-MM`. Used for effective 1-month comparison only. An ineligible pair falls back to the latest eligible pair. |

The success envelope includes `currency`, `localDate`, `currentMonth`, the
effective `selection`, `history` with requested and covered completed ranges,
and `expenseCategories` with owned IDs, names and archive flags. Its analysis
fields are `monthlyResult`, `consistency`, `composition`, `categoryTrend`,
`drivers`, `unusualMonths` and `yearOverYear`. The response preserves the
builders' counts, activity and availability flags, empty lists and nullable
values. `categoryTrend` is null without a selected owned expense category.
It uses that category's account-local creation month, even when it predates
the account's first recorded actual.

Money and percentages are decimal strings, including signed sub-cent Drivers
changes and the canonical nullable contribution percentages. A statement
snapshot returns category references, first activity and eligible actuals.
The reader groups exact sums by transaction month, type and category when
they fit the builders’ Decimal precision. At higher magnitudes it supplies
the ungrouped values to the same builders. It includes every actual
through the account's reference date for the last 24 completed months and the
current partial month. It also checks earlier first activity for eligibility.
Source and note fields, raw transactions and other users' data are excluded
from the mobile response.
Malformed queries return `400`; invalid field syntax returns `422`. Normal
no-data and insufficient-history states use `200`.

Confirmed transaction and category writes invalidate the native Insights
cache. Generated handling and undo also invalidate it. All recorded plan
recoveries conservatively invalidate Insights; closed receipts preserve it.
Recorded transaction, category and plan receipts revalidate the web Insights
path in case the original write response did not reach its revalidation step.
[E1 plan and client contract](MOBILE_PHASE_E_INSIGHTS_PLAN.md#mobile-api)

### Phase F Settings and CSV

`GET /api/v1/settings/time-zone` returns the current zone, supported IANA
choices and a revision. `PATCH` compares that revision under the account lock.
A stale revision returns `STALE_RECORD` and the client refreshes its profile
before it reports the active financial calendar. Existing `/me` stays the
authoritative profile and its contract is unchanged.

`/api/v1/settings/import` accepts bearer-authorized control messages and
1 MiB binary chunks. At most 32 file chunks and eight decision chunks belong
to one staged draft. CSV remains limited to 10,000 data rows. Server preview
binds the file, account, session, classification snapshot, time zone and
column mapping. `confirm` and `reconcile` require an operation UUID in the
`Idempotency-Key` header. The outcome reports imported, skipped-duplicate,
created-category and created-subcategory counts, and the latest month
containing any inserted row. A zero import has no imported month. Equivalent
replay returns the original outcome and a changed or closed confirmation key
returns `CSV_IMPORT_CONFLICT`. Reconciliation returns the committed outcome or
seals an absent operation so delayed delivery cannot commit it.

`MOBILE_CSV_CONFIRMATION_PAUSED=true` is a server-side admission control for
native confirmation. After account and setup validation, new confirmations
receive `TEMPORARILY_UNAVAILABLE`. Reconciliation retains the account-scoped
recorded or closed contract. Operate the pause with compatible routing and
drain according to the [containment runbook](MOBILE_CSV_ROLLBACK.md).

Drafts expire after 30 minutes and are scoped to the user and native session.
Applying the isolated development migration adds unlogged draft tables and
one durable outcome table. Revocation, setup loss and confirmation remove
the corresponding draft. Each maintenance pass may remove up to eight
expired drafts. Existing maintenance and account-lifetime record receipts
retain their contracts. See the [Phase F plan](MOBILE_PHASE_F_PLAN.md) for
data lifecycle and release limitations.

`GET /api/v1/settings/export?month=YYYY-MM` returns an authenticated private
CSV attachment or HTTP 204 for an empty selection. It shares the web query and
serializer. The mobile read has a 100,000-row cap and a conservative 64 MiB
encoded-size estimate. Over the mobile bound it returns `EXPORT_TOO_LARGE`
and the user can use the existing web download. No legacy endpoint changes
its response contract.

## Ordering and database limits

The trusted source policy for each route must commit before lifecycle work.
Exchange commits the challenge budget before Google verification. Refresh
locks the session and rereads credential history. It commits replay
revocation for a recognized consumed credential before any session budget
check and maps the result to the generic authentication rejection. For a
live current credential, it admits the session inside the existing refresh
transaction, samples PostgreSQL time again, and rotates only if both
deadlines remain live. If expiry passed after admission, the attempt stays
charged and the credential stays unconsumed. A failed rotation rolls back
its session admission together with its writes. Lock ordering is
session then bucket, or session then capacity then bucket. Source admission
and cleanup take no session locks.

The preliminary challenge lookup and bearer authentication each use one
fresh SQL statement in a short Read Committed transaction. The preliminary
read finishes before Google work starts. The
[mobile pg executor](MOBILE_DATABASE_TRANSACTION_SAFETY.md#task-5d3b2-mobile-transaction-owner)
uses two seconds for acquisition and setup, five seconds for callback work
and two seconds for terminal SQL, up to nine seconds per database operation.
PostgreSQL has transaction-local limits of 1.5 seconds for lock waits,
three seconds per statement and seven seconds idle in a transaction.
An ambiguous refresh commit discards its connection and returns a generic
service failure without credentials or an automatic retry. The native
client preserves the lost-response recovery policy, which can require
fresh Google sign-in. [Direct PostgreSQL instrumented-pool tests passed](MOBILE_POSTGRES_VERIFICATION.md#task-5d3b3b-results).
Keep the API disabled on shared Preview and stage production releases within
the approved [owner-only rollout controls](DEPLOYMENT.md#android-owner-only-production-pilot).

The code logs no credentials, request or response bodies, user or Google
claims, digests, raw source values, parameters, secrets or raw exceptions.
Before enablement, verify Vercel runtime and firewall logs, observability
integrations and database logging do not capture those values. Keep the web
Prisma adapter debug namespace `prisma:driver-adapter:pg` disabled,
including wildcard settings that would enable it. Restrict
operational diagnostics to route, request ID, safe category, timing and
aggregate counts. Vercel can record request paths, so clients must never
send credentials in URLs. [Vercel runtime logs](https://vercel.com/docs/logs/runtime)

## Owner-only production configuration

Scope every setting to Production. On the canonical HTTPS origin
`https://www.cashcontour.com`, the API requires `VERCEL=1`,
`VERCEL_ENV=production` and an unambiguous platform-owned
`x-vercel-forwarded-for`. Set `MOBILE_AUTH_PRODUCTION_INGRESS=vercel` only
after a protected test on the intended ingress. Keep the private tailnet key
unset. Require duplicate Authorization field lines to be refused at ingress
or preserved so the bearer guard rejects them. A single valid-looking value
after normalization is insufficient evidence. If direct ingress cannot
provide this guarantee, keep the production API disabled until an approved
boundary does. Auth POST routes take credentials in JSON and reject an
Authorization header on the production origin.

| Production setting | Value or preflight |
| --- | --- |
| `MOBILE_AUTH_API_ENABLED` | `false` until deliberately enabled in a new deployment. |
| `MOBILE_PILOT_OWNER_USER_ID` | One internal `User.id`, verified through its existing linked Google account and completed setup. Resolve it privately. Exchange, bearer access and refresh verify the same ID. Removing or changing the ID denies previously issued credentials for the removed owner on the new deployment. |
| `MOBILE_GOOGLE_AUDIENCE` and `MOBILE_GOOGLE_ALLOWED_PRESENTERS` | Dedicated mobile Web client and explicit permitted presenter IDs for the registered Android signer. Validate the existing `sub` link, signed nonce, audience and any presenter claim. Web OAuth keeps its current client and secret. |
| `MOBILE_RATE_LIMIT_KEY_SECRET` and `MOBILE_TRANSACTION_CURSOR_SECRET` | Separate random 32-byte canonical base64url values, separate from web secrets. Keep both stable across app deployments. Rotate the limiter key using the [drain protocol](MOBILE_RATE_LIMITS.md#trusted-source-and-bucket-keys). Cursor rotation makes existing cursors invalid and clients restart from page one. |
| `DATABASE_URL` | Verified TLS to the existing production Neon transaction pooler. Retain the mobile pool cap of two connections per instance, 1.5-second acquire timeout and ten-second idle timeout. Verify headroom across concurrent warm Vercel instances including existing web Prisma connections and operational connections. Keep the direct migration URL outside the request runtime. |

Use the existing application [rate policies](MOBILE_RATE_LIMITS.md#pilot-policies)
and verify Vercel admission and a path-scoped emergency deny before opening
mobile access. Keep runtime traces, WAF logs and log drains free of request
credentials and bodies, database parameters, Google claims and financial
responses. Use route, status, elapsed time, random request ID and aggregate
counts for diagnostics. Keep the API closed until the hourly maintenance run,
its narrow authorization, and its missed-run alert are verified.

## Pilot maintenance and enablement

Vercel Schedules runs `mobile-auth-maintenance` hourly at minute 17 UTC
with the Hobby delivery window. The schedule calls a Production-only
`POST /api/internal/mobile-maintenance` using a dedicated 32-byte random
base64url `CRON_SECRET`. This credential authorizes only this operation and
never leaves Vercel. The runner uses the existing verified-TLS pooler and
transaction executor through a distinct single-connection pool. Its eight-second
connection and nine-second transaction startup budgets allow Neon to wake from
idle. Interactive mobile requests retain their shorter deadlines.
Preview schedules start inactive, and the route refuses Preview calls before
connecting to PostgreSQL. GitHub Actions would add a second runtime and
authorization path, minute usage, and scheduling delays on the default branch.
[Vercel Schedules limits](https://vercel.com/docs/schedules/limits) ·
[Scheduled handler authorization](https://vercel.com/docs/schedules/handle-runs) ·
[GitHub scheduled workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

A run performs two separate transactions. Auth cleanup removes at most 50
expired challenges, 20 absolutely expired session rows, and 200 refresh-history
rows. Limiter cleanup reclaims at most 200 expired buckets. The transactions
preserve active records, keep consumed refresh history through its parent's
absolute expiry, and leave all transaction receipts outside cleanup. Duplicate
deliveries can safely run the same bounded cleanup again. Path schedules do
not retry failures. Session validity and rate enforcement remain independent
of successful cleanup.

At 500 stored challenges, an issuance transaction reclaims one expired batch
and rechecks capacity before inserting. A PostgreSQL transaction advisory lock
serializes issuance. A new bucket allocation at the 10,000-row cap can reclaim
one expired batch while holding the existing capacity lock, with deletion and
ledger changes in the same transaction. Both paths fail closed if active
records fill capacity. An owner making ten sign-in attempts in an hour fits in
one scheduled challenge batch. A single unauthenticated source can create up to
600 challenges in an hour under its 10/minute policy if capacity is available,
and an influx from many sources can hit either storage cap sooner. Demand cleanup
keeps expired records from exhausting admission between hours. Sustained
distributed traffic can still consume live capacity or infrastructure usage.
Use the platform firewall and disable the pilot if high usage persists.

Use one independent Healthchecks.io Free check with a 60-minute period and
25-minute grace, and verify alert delivery to the owner. Save its ping URL as
the Production-only `MOBILE_MAINTENANCE_HEARTBEAT_URL` secret. The runner sends
only success/failure, with no request, credential, or account details. It reports
failure for either database error, a full batch, or occupancy at or above 400
challenges or 8,000 buckets after cleanup. If the runner misses the grace period
or can't deliver the heartbeat, the monitor alerts independently. Use the
aggregate counts in Vercel logs to diagnose the affected batch. On repeated
failure or pressure, publish the mobile-only deny, verify web health, and review
the existing schedule and database usage before reopening. [Healthchecks documentation](https://healthchecks.io/docs/)

Budget 744 invocations in a 31-day month before manual runs, against Vercel's
5,000-run Hobby schedule allowance. Budget two seconds of active CPU per
invocation, about 0.42 CPU-hours monthly. The 36-second wall-clock limit covers
the two transaction time budgets and the heartbeat. At five minutes of Neon
idle time and 0.25 CU, budgeting six minutes per run adds about 18.6 CU-hours
per 31 days. Recheck measured use together
with the web and shared infrastructure before activation and after the first
pilot day. Confirm the production schedule, a successful run after Neon has
gone idle, the missed-run alert, diagnostic redaction, and failed/duplicate run behavior while
the WAF block and mobile enable flag remain in place. [Neon Free limits](https://neon.com/blog/neon-free-plan-1-gb-per-project)

## Task 5E HTTP and transaction verification

The Android account pilot uses the existing private Tailscale Serve path,
[Caddy](../tools/mobile-account/Caddyfile) on loopback and a loopback-only
Next.js process. Keep Funnel off. Caddy requires both the Serve-injected
login and the peer IP of the approved operator or test device, rejects
ambiguous Authorization before Next, strips mobile cookies, and replaces
client-supplied ingress and source headers. Set a random 32-byte lowercase
hex `MOBILE_AUTH_PRIVATE_PROXY_KEY` in the Caddy and Next processes and
provide the expected login and JSON array of authorized peer IPs to Caddy as
`CASHCONTOUR_TAILNET_LOGIN` and `CASHCONTOUR_TAILNET_IPS`. The app
uses the source only to derive a rate-limit key. Keep it out of diagnostics.
Use scoped runtime and migration credentials on the isolated Neon project.
Keep `MOBILE_AUTH_API_ENABLED=false` except during controlled isolated checks
and the approved exercise. Turn the flag off, take down the exact Serve
mapping, stop the loopback processes and clean up the dedicated project.

On December 2, the isolated PostgreSQL 17 project applied all 12 committed
migrations. The real Neon transaction pooler passed rollback and reuse,
two account reads, refresh rotation, replay revocation, per-device logout,
rate-limit enforcement, and both maintenance service calls. The Google
checks used synthetic signed proofs and tested wrong audiences, presenters
and nonces, and an unlinked subject. The private HTTPS chain rejected
separate duplicate Authorization field lines, replaced spoofed peer and
login headers, and passed method, body-size, and disabled-flag checks.
Through that same chain, an operator canary read the enrolled account's
preferences, rotated the session, revoked it, and verified the source
rate-limit response. PostgreSQL statement and error-parameter logging were
disabled for these checks. The signed Android development APK built from
`d370f6e` matches the development Google registration. Its Android bundle
compiled and was served through the private HTTPS relay. Browser setup
requires a separate web session and advertises the expected isolated Google
callback.

On December 2, 2026, the signed Android app authenticated the enrolled
Google account against a fresh isolated Neon project. The device displayed
`EUR`, `Asia/Nicosia`, and completed setup from `GET /api/v1/me`. After the
test account's time zone was cleared, the app opened web setup. The owner
signed into the browser independently, saved the time zone, and saw the
completed setup in the native app on return. Closing and reopening the app
restored the account without another Google prompt. PostgreSQL recorded one
refresh rotation and a revoked session with zero active mobile sessions
after device logout. Production enablement is a separate release decision.

The financial-read pilot reused the signed Android APK and private ingress
with a new isolated PostgreSQL 17 project and fictional transactions.
The three GETs passed 18 authenticated and rejected-request cases covering
whole-month Decimal totals, negative and zero values, archived history,
setup and ownership checks, and 25-plus-5 pagination with tied timestamps.
A separate check confirmed that a page continues after its cursor row is
deleted. The dashboard totals matched an independent database sum over the
same account month. The web Monthly Snapshot and mobile endpoint use the same
server operation for those totals.

During the financial-read pilot, the signed Android APK displayed the
expected fictional income of EUR 1,234.56, expenses of EUR 460.73, and net of EUR 773.83.
The device confirmed pull-to-refresh, loading another transaction page, finding
an archived purchase through its category filter, and returning to Google
sign-in after sign-out. The isolated database recorded the device session as
revoked with zero active device sessions. The pilot project, private routes,
local processes, and temporary credentials were removed after verification.

### Android expense acceptance

The new receipt migration was applied to an isolated PostgreSQL 17 project.
The actual Neon transaction pooler passed concurrent same-key writes, scoped
key reuse across accounts, maximum-scale money, independent identical purchases,
response loss, replay after deletion, and atomic rollback when receipt
persistence failed. Reconciliation confirmed committed results and closed
unwritten keys against late arrivals.

The existing signed Android APK saved a fictional EUR 12.34 expense with
Groceries and Produce. Actual expenses moved from EUR 400.12 to EUR 412.46
and net from EUR 834.44 to EUR 822.10. The phone showed the expense once.
The fresh authenticated web Transactions response returned the same ID, and
the web dashboard matched the exact totals. The database held one expense
with one successful receipt. The device restored its session and signed out;
the isolated database confirmed rotation and revocation.

The isolated project, private routes, processes, and credentials were removed.
Production enablement requires a separately approved release, verified
production ingress and session maintenance, production-targeted credentials
and migrations, and a signed build configured for that approved API origin.

### General pilot checklist

- Verify all route methods at the approved ingress, including automatic
  Next.js responses, generic failures, the bodyless logout response,
  cache headers, request IDs, retry hints, and absence of CORS or cookie
  authentication. Verify the disabled flag before any sensitive work.
- Send declared, streamed, chunked, encoded and ambiguous HTTP requests
  through the actual proxy and runtime. Check byte limits, cancellation,
  timeouts, header normalization, address spoofing and transport-level
  failures that may occur before an app handler runs. Verify that duplicate
  wire Authorization fields are rejected or reach the guard as ambiguous
  values before enabling bearer-protected routes.
- Use independent database connections and held locks to test source
  admission before session work, session budget races and rollover, replay
  despite saturation, both lock orders for refresh/logout, expiry during
  admission, capacity and cleanup, and rollback after a failed rotation.
  Interrupt a commit separately and inspect final state without assuming
  that the caller received credentials.
- Verify absence of request credentials and response tokens in deployed
  diagnostics, and exercise approved maintenance bounds, retention,
  access control and emergency disablement. Keep preview and production
  data and configuration isolated.

The [offline route tests](../lib/api/v1/mobile-auth.test.ts) exercise the
actual handlers, bearer guard, Google verification with synthetic signing
keys, and transaction-bound limiter against a database double. Root lint
and all 308 regression tests passed before the type-only logout correction.
The product owner confirmed that `npm run typecheck` passed with the
correction in `66a665e`. Task 5D.3B.3B passed the direct executor and
service suite on disposable PostgreSQL. Deployed HTTP, production pool
behavior, and transport-level verification still require the live checks
above.
