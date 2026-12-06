# Deployment and public discovery

Operational details for the maintained CashContour deployment. For a local
checkout, start with the [README](../README.md#local-development). Architecture
and environment decisions are recorded in [TECH_DECISIONS.md](TECH_DECISIONS.md).

## Deployment

Vercel builds Git pushes automatically except on the exact `mobile-dev` branch.
`main` is the Production branch. Other eligible branches, including
`codex/preview`, use Preview. Local commits do not deploy, and commit messages
do not require a deployment marker.

Keep the project's **Ignored Build Step** set to **Custom** with this rule.
Exit code `0` skips the build for `mobile-dev`. Exit code `1` lets every other
branch proceed through the existing deployment flow.

```bash
if [ "$VERCEL_GIT_COMMIT_REF" = "mobile-dev" ]; then exit 0; else exit 1; fi
```

### Environment separation

| Setting | Production | Preview / Development |
| --- | --- | --- |
| Neon branch and database | `production` / `neondb` | `preview` / `previewdb` |
| `DATABASE_URL` | Production pooled URL, Production only | Preview pooled URL, all preview branches and Development |
| `NEXTAUTH_SECRET` | Existing production secret | Separate non-production secret |
| Google OAuth credentials | Existing Google client | Same client with preview callback registered |

All preview deployments and local development share the persistent preview
database. It starts without production records and uses the preview-only
`preview_owner` role. Never put production database credentials in Preview,
Development, or local `.env.local`. Keep `.env.test.local` separate.

Create Neon's `preview` branch using Schema only, with auto-deletion disabled.
Create the `preview_owner` role and a fresh `previewdb` database on that branch.
Leave the copied `neondb` unused: its tables exist but its migration-history rows
were not copied, so it cannot be initialized by replaying migrations normally.
Do not install automatic per-deployment Neon branching for this shared setup.

### Fictional preview sample data

After signing in through Google on the preview app and completing currency and
time-zone setup, populate that existing account explicitly:

```powershell
npx tsx prisma/seed.ts goneaway182@gmail.com
```

The seed requires the known Neon preview endpoint, `previewdb`, and the
`preview_owner` role. It uses `.env.local` unless `DATABASE_URL` is already
exported. It refuses other targets and never creates a user or changes setup.
Local development and Preview deployments share these sample records.

It adds labeled fictional categories, 24 completed months plus current-month
transactions, monthly planned items and occurrences, and one opening balance
adjustment, using the account's currency and time zone. Stable account-specific
IDs prevent duplicates. Repeating the seed adds missing records and preserves
existing records; incompatible ownership or relationship changes abort the
entire transaction. It can recreate deleted sample records when run again.
New generated transactions inherit the saved template Source and Note, including
edits made after an earlier seed run.
An opening adjustment keeps its original month on later runs. No migrations
are applied. Success prints inserted/skipped counts after relationship checks.

Targeted regression checks: `npx tsx --test prisma/preview-seed.test.ts`.

### Manual migrations

`DATABASE_URL` is the pooled application connection. Prisma CLI prefers the
optional direct `DATABASE_URL_UNPOOLED`, falling back to `DATABASE_URL`.
Exported variables take precedence over dotenv files; `.env.local` takes
precedence over `.env`. In `APP_ENV=test`, Prisma uses `.env.test.local`'s
`DATABASE_URL` or an explicitly exported test `DATABASE_URL`, never a non-test
direct URL or an implicit local/default database.

Before each migration, verify the endpoint, database, and role. Use the direct
preview connection to initialize `previewdb` and test committed migrations:

```powershell
$env:DATABASE_URL_UNPOOLED = '<direct preview/previewdb connection string>'
npx prisma migrate deploy
Remove-Item Env:\DATABASE_URL_UNPOOLED
```

When changing migration targets, explicitly set `DATABASE_URL_UNPOOLED`; setting
only `DATABASE_URL` does not override a configured direct URL. Apply tested,
backward-compatible migrations to production before merging dependent code.
The build command does not apply migrations. Do not use `migrate dev`, `db push`,
or reset commands against production or the shared preview database; author new
migrations against a disposable development database instead. Never copy preview
records into production. Vercel rollbacks do not roll back database migrations.

### Preview authentication and release

The production Google OAuth callback is
`https://www.cashcontour.com/api/auth/callback/google`. Keep it registered on the
existing Google OAuth client alongside the localhost and stable preview callbacks.
Google consent-screen branding should use CashContour, homepage
`https://www.cashcontour.com`, and authorized domain `cashcontour.com`; these
provider settings are maintained outside this repository.

Keep `NEXTAUTH_URL` unset on Vercel with system environment variables enabled.
Locally, keep `NEXTAUTH_URL=http://localhost:3000`. Use the stable branch domain
shown in the deployment's Domains, not a commit-specific domain. Register its
exact `https://<branch-host>/api/auth/callback/google` URL in the existing Google
OAuth client without removing production or localhost callbacks. Other branches
need their own callback registration to test Google login. Keep Vercel's preview
login protection enabled.

Use the long-lived `codex/preview` branch for a reusable authenticated preview.
Verify login, setup, and fictional transactions there, then merge to `main` for
a new Production build with Production variables. Do not promote an existing
preview artifact as the release path. Environment changes affect new deployments
only. Coordinate schema changes because all preview branches share one database.

### Web dependency advisory exposure

The December 2026 web security update resolves the advisories for Next.js,
NextAuth, `cross-spawn`, and `proxy-addr` while retaining Prisma 7.10.1.
The independent remediation is released on `main` at
[`7551a6f`](https://github.com/VasileiosZisis/money-tracker-app/commit/7551a6f756cf0fe7abd329e51c48f05965833a97).
It also requires completed account setup before either CSV import handler
reads the request body. This web release included no mobile migrations or
mobile API activation. [Maintenance tracking](ROADMAP.md#prioritized-maintenance)

- Production application request validation uses Zod 4.6.7, above the advisory's
  4.6.6 fix. Collection lengths are checked before element validation.
  The demo keeps its existing caps, category editing caps additions at 1,000 per
  save, and CSV preview and confirmation cap each batch at 10,000 rows. The
  native lockfile separately resolves Zod 4.6.7 for lint tooling.
  [Closed issue #3](https://github.com/VasileiosZisis/money-tracker-app/issues/3) ·
  [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
  Source limits are in [the validators](../lib/validators/) and
  [shared CSV limits](../lib/import/shared.ts).
- Prisma CLI 7.10.1 resolves Effect 3.20.0 through `@prisma/config` and runs at
  build time against the checked-in Prisma config. The advisory affects
  versions through 3.22.0 and is fixed in 3.22.1. Web requests use the
  generated Prisma client and PostgreSQL adapter.
  [Effect advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw)
- shadcn 4.1.0 resolves Zod 3.25.76 and, via `ts-morph` and
  `@ts-morph/common`, minimatch 10.2.6. The app imports shadcn's Tailwind
  stylesheet. No request path into these CLI parsers was identified. The
  mobile lockfile also resolves minimatch 10.2.6 through Expo fingerprinting,
  a development and build tool. Minimatch 11.0.1 fixes glob amplification
  and 11.0.8 fixes the escaping behavior. Both fixes are outside these
  parents' current dependency ranges.
  [Glob amplification advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) ·
  [Glob escaping advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4) ·
  [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

The residual advisories apply to tooling inputs, including project config,
registry content, and workspace paths or patterns. Development and CI can
still be affected if applicable untrusted inputs reach those paths. Review
supported parent updates and recheck clean install, generation, lint, build and
EAS archive behavior as applicable. [Open issue #2](https://github.com/VasileiosZisis/money-tracker-app/issues/2)

### Android owner-only production pilot

The Android APK targets `https://www.cashcontour.com` and uses the existing
production database and linked Google account. Keep the API disabled during
staging and on shared Preview. See the [standalone APK profile](../mobile/README.md#standalone-android-owner-pilot)
and [production API settings](MOBILE_AUTH_API.md#owner-only-production-configuration).

The steps below record the approved initial rollout and its safeguards. The
[acceptance record](#december-6-2026-acceptance) is the implemented baseline for
later releases. Verify migration status before future rollouts.

1. Qualify the exact candidate on an isolated database and protected Vercel
   deployment. Record the previously healthy Production deployment ID. With
   production access separately approved, match the Neon project, branch,
   database and direct migration role, inspect migration history and checksums,
   and confirm the available restore window.
2. With merge and deployment approval, stage the reviewed backend on Production
   with `MOBILE_AUTH_API_ENABLED=false`. The build only generates the Prisma
   client. All mobile DB-dependent handlers stop while disabled. Smoke-test
   the disabled routes and verify existing web sign-in, setup and financial reads.
3. With separate migration approval, run the locked Prisma `migrate deploy`
   once with the explicit, verified `DATABASE_URL_UNPOOLED`. Only these pending
   migrations are expected, in this order:
   - `20261126120000_add_mobile_session_foundation` creates challenge, session
     and refresh tables, with a foreign key to `User`.
   - `20261126130000_add_mobile_rate_limits` creates the bucket and capacity
     tables and sets the singleton counter to zero.
   - `20261203120000_add_mobile_write_receipts` creates durable per-user
     receipts and adds a foreign key to `User`. Receipts survive deletion of the
     recorded transaction.

   Each migration has its own transaction and builds indexes on its new
   tables. The foreign keys can briefly take locks on `User`; use a quiet
   window and an operator-approved lock and statement budget. Verify status,
   the mobile constraints and the empty capacity baseline. If a migration
   fails, stop and inspect status, locks and the exact migration record.
   Earlier transactions may already have committed. Verify catalog state before
   any reviewed `migrate resolve` or retry.
4. Verify web sign-in and financial reads again, including existing transaction
   history and settings. Keep `MOBILE_AUTH_API_ENABLED=false` and the Production
   mobile-only firewall block in place. With release approval, deploy the
   reviewed maintenance change, configure its dedicated `CRON_SECRET` and
   heartbeat secret, and verify scheduled cleanup, alerts and quota headroom.
   Confirm the edge blocks `/api/v1` and its descendants, normal web access
   works, and the maintenance endpoint rejects unauthorized calls without a
   database connection. [Pilot maintenance](MOBILE_AUTH_API.md#pilot-maintenance-and-enablement)
5. After activation approval, configure only the verified Production owner ID,
   dedicated Google client IDs, and approved ingress. Build the enabled revision
   with the mobile firewall block still in place. Keep the healthy disabled
   deployment available for rollback. Open the mobile path for the controlled
   acceptance window. Verify live source handling and bearer rejection, rate
   limiting, and diagnostics with non-sensitive inputs, then complete fresh
   web Google sign-in and APK sign-in on the existing account. Check preferences
   and balances, record one real expense chosen by the owner, verify exactly one
   matching web entry, then verify cold session restore and logout. If an
   acceptance check fails, immediately re-enable the mobile firewall block and
   roll back to the disabled deployment. Keep web authentication untouched.

For an incident, apply the rehearsed Vercel Firewall deny rule for the exact
`/api/v1` path and its descendants across project origins. Roll the Production
alias back to the known healthy disabled deployment, then reset the environment
flag and verify the denial and web health. Vercel variable edits affect new
deployments. An app rollback leaves the additive schema and financial rows in
place. Retain all write receipts, including closed keys, so a replay cannot
duplicate a saved expense after re-enablement. Revoke affected mobile sessions
before reopening after a credential incident.

#### December 6, 2026 acceptance

- Production serves `578b3e18f9dc04a9af2716f4424931859bf247e8` from
  `dpl_56mG2SMnzJjLeTZAeBDcqzdw3pAt` with owner-only mobile access. The
  disabled rollback deployment is `dpl_4Zycd5jvv7cN9QYv7RhnjPYLuHZE`. The
  exact Production `/api/v1` deny remains configured and ready to publish.
- The three additive migrations listed above were applied to the verified
  production database and migration history and checksums were verified.
- The hourly maintenance job passed from a confirmed suspended Neon compute
  and succeeded again on its regular schedule at 10:29 UTC. The independent
  Healthchecks.io monitor delivered both the failure and missed-run acceptance
  alerts. The schedule runs independently of the owner's computer.
- Fresh web Google sign-in and signed standalone Android sign-in passed.
  The owner confirmed matching Android dashboard totals and web transaction
  history, then recorded one expense and saw it exactly once on the web. The
  owner deleted it afterward. The committed receipt was retained. The app
  restored its session after reopening, revoked that session on logout, and
  established a new owner session on the final sign-in.
- Production rejected separate duplicate Authorization headers over HTTP/1.1
  and HTTP/2. The alternate hostname could not serve the mobile API, and a
  client-supplied source header did not bypass the rate limit.

## Public metadata and indexing

- The official metadata base is `https://www.cashcontour.com`; the homepage and
  public demo have their own query-free canonical URLs and branded sharing cards.
- Only Vercel Production (`VERCEL_ENV=production`) permits indexing. Preview,
  Development, and local environments use `noindex`, block crawling through
  `robots.txt`, and publish an empty sitemap. Preserve Vercel preview protection.
- The production sitemap contains only `/` and `/demo`. Login, onboarding,
  and authenticated workspaces use `noindex, follow`; authentication remains
  the access-control boundary. Production robots rules exclude `/api/` and
  allow crawling login so its `noindex` can be read.
- Browser titles use CashContour with individual workspace titles. The existing
  favicon and browser-mode manifest remain unchanged.

