-- Dedicated disposable E3 owner fixture. Provide review_subject and scenario.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('cashcontour.e3_subject', :'review_subject', true) \gset review_
SELECT set_config('cashcontour.e3_scenario', :'scenario', true) \gset review_

DO $seed$
DECLARE
  subject text := current_setting('cashcontour.e3_subject', true);
  scenario text := current_setting('cashcontour.e3_scenario', true);
  owner_id constant text := 'phase-e3-review';
  today date := (clock_timestamp() AT TIME ZONE 'Europe/Chisinau')::date;
  start_month date := date_trunc('month', today);
BEGIN
  IF current_database() !~ '^cc_pgtest_[0-9a-f]{32}_fresh$'
    OR coalesce(current_setting('cashcontour.fixture_marker', true), '') !~ '^[0-9a-f]{64}$'
    OR subject !~ '^[0-9]{5,32}$' OR scenario NOT IN ('full', 'limited', 'current', 'empty', 'income-only')
    OR EXISTS (SELECT 1 FROM "User" WHERE "id" <> owner_id)
    OR EXISTS (SELECT 1 FROM "Account" WHERE "userId" <> owner_id OR "provider" <> 'google' OR "providerAccountId" <> subject)
    OR EXISTS (SELECT 1 FROM "Transaction" WHERE "id" !~ '^phase-e3-(payroll|household|transit|pantry)-([0-9]|1[0-2])$')
  THEN RAISE EXCEPTION 'Dedicated isolated Phase E3 review fixture required';
  END IF;

  INSERT INTO "User" ("id", "name", "currency", "timeZone", "hasCompletedSetup", "updatedAt")
  VALUES (owner_id, 'Spending habits fictional review', 'EUR', 'Europe/Chisinau', true, now())
  ON CONFLICT ("id") DO NOTHING;
  INSERT INTO "Account" ("id", "userId", "type", "provider", "providerAccountId")
  VALUES ('phase-e3-review-google-link', owner_id, 'oauth', 'google', subject)
  ON CONFLICT ("id") DO NOTHING;
  INSERT INTO "Category" ("id", "userId", "name", "type", "isArchived", "createdAt", "updatedAt")
  SELECT 'phase-e3-' || slug, owner_id, name, kind::"TransactionType", archived,
    start_month - make_interval(months => age), now()
  FROM (VALUES
    ('payroll', 'Fictional payroll', 'INCOME', false, 12),
    ('household', 'Fictional household and community maintenance', 'EXPENSE', false, 12),
    ('transit', 'Fictional archive transit', 'EXPENSE', true, 12),
    ('pantry', 'Fictional new pantry', 'EXPENSE', false, 2),
    ('unused', 'Fictional unused recreation', 'EXPENSE', false, 12),
    ('short', 'Art', 'EXPENSE', false, 12),
    ('wide', 'Fictional Wide Warehouse Workshop WWWWWWWWWWWWWWW', 'EXPENSE', true, 0)
  ) AS categories(slug, name, kind, archived, age)
  ON CONFLICT ("id") DO NOTHING;

  INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "source", "updatedAt")
  SELECT 'phase-e3-' || actual.slug || '-' || samples.age, owner_id, actual.kind::"TransactionType", actual.amount,
    to_char(
      CASE WHEN scenario = 'empty' OR (scenario = 'current' AND samples.age > 0) OR (scenario = 'limited' AND samples.age > 2)
        OR (scenario = 'income-only' AND actual.kind = 'EXPENSE')
        THEN start_month + make_interval(months => samples.age + 1)
        WHEN samples.age = 0 THEN today
        ELSE start_month - make_interval(months => samples.age)
      END, 'YYYY-MM-DD'),
    'phase-e3-' || actual.slug, 'Fictional Spending habits review', now()
  FROM (VALUES
    (12, 2200, 950, 100, 0), (11, 2400, 1200, 0, 0), (10, 2200, 1100, 120, 0),
    (9, 2300, 1050, 800, 0), (8, 2100, 1200, 0, 0), (7, 2300, 1250, 475, 0),
    (6, 2000, 1200, 200, 0), (5, 2400, 0, 550, 0), (4, 2200, 1400, 0, 0),
    (3, 1900, 1300, 700, 0), (2, 2600, 1450, 0, 45.25), (1, 2100, 1600, 600, 0),
    (0, 875.34, 654.12, 0, 22)
  ) AS samples(age, income, household, transit, pantry)
  CROSS JOIN LATERAL (VALUES ('payroll', 'INCOME', income), ('household', 'EXPENSE', household),
    ('transit', 'EXPENSE', transit), ('pantry', 'EXPENSE', pantry)) AS actual(slug, kind, amount)
  WHERE actual.amount > 0
  ON CONFLICT ("id") DO UPDATE SET "localDate" = EXCLUDED."localDate", "updatedAt" = now();
END
$seed$;
COMMIT;
