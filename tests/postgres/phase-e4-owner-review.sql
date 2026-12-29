-- Dedicated fictional Insights account. Run after the private fixture attestation.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('cashcontour.e4_subject', :'review_subject', true) \gset review_
SELECT set_config('cashcontour.e4_scenario', :'scenario', true) \gset review_

DO $seed$
DECLARE
  subject text := current_setting('cashcontour.e4_subject', true);
  scenario text := current_setting('cashcontour.e4_scenario', true);
  owner_id constant text := 'phase-e3-review';
  today date := (clock_timestamp() AT TIME ZONE 'Europe/Chisinau')::date;
  start_month date := date_trunc('month', today);
BEGIN
  IF current_database() !~ '^cc_pgtest_[0-9a-f]{32}_fresh$'
    OR coalesce(current_setting('cashcontour.fixture_marker', true), '') !~ '^[0-9a-f]{64}$'
    OR subject !~ '^[0-9]{5,32}$' OR scenario NOT IN ('full', 'thin', 'six', 'annual-thin', 'steady', 'empty')
  THEN RAISE EXCEPTION 'Dedicated isolated Phase E4 review fixture required';
  END IF;

  LOCK TABLE "User", "Account", "Category", "Transaction", "PlannedBillOccurrence", "PlannedIncomeOccurrence"
    IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM "User" WHERE "id" <> owner_id)
    OR EXISTS (SELECT 1 FROM "Account" WHERE "userId" <> owner_id OR "provider" <> 'google' OR "providerAccountId" <> subject)
    OR EXISTS (SELECT 1 FROM "Category" WHERE "userId" <> owner_id OR "id" !~ '^phase-e[34]-')
    OR EXISTS (SELECT 1 FROM "PlannedBillOccurrence" WHERE "transactionId" IS NOT NULL)
    OR EXISTS (SELECT 1 FROM "PlannedIncomeOccurrence" WHERE "transactionId" IS NOT NULL)
    OR EXISTS (SELECT 1 FROM "Transaction" WHERE "userId" <> owner_id OR "source" IS NULL OR NOT (
      ("id" ~ '^phase-e3-(payroll|household|transit|pantry)-([0-9]|1[0-2])$' AND "source" = 'Fictional Spending habits review')
      OR ("id" ~ '^phase-e4-(salary|home|transport|workshop|legacy|new|precise)-([0-9]|1[0-9]|2[0-4])$'
        AND "source" = 'Fictional Changes review')))
  THEN RAISE EXCEPTION 'Dedicated isolated Phase E4 review fixture required';
  END IF;

  INSERT INTO "User" ("id", "name", "currency", "timeZone", "hasCompletedSetup", "updatedAt")
  VALUES (owner_id, 'Insights fictional review', 'EUR', 'Europe/Chisinau', true, now())
  ON CONFLICT ("id") DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE "id" = owner_id AND "currency" = 'EUR'
    AND "timeZone" = 'Europe/Chisinau' AND "hasCompletedSetup")
  THEN RAISE EXCEPTION 'Unrecognized Insights review preferences';
  END IF;
  INSERT INTO "Account" ("id", "userId", "type", "provider", "providerAccountId")
  VALUES ('phase-e3-review-google-link', owner_id, 'oauth', 'google', subject)
  ON CONFLICT ("id") DO NOTHING;

  INSERT INTO "Category" ("id", "userId", "name", "type", "isArchived", "createdAt", "updatedAt")
  SELECT 'phase-e4-' || slug, owner_id, name, kind::"TransactionType", archived,
    ((start_month - make_interval(months => age)) AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'UTC', now()
  FROM (VALUES
    ('salary', 'Fictional salary', 'INCOME', false, 24),
    ('home', 'Fictional housing and community maintenance', 'EXPENSE', false, 24),
    ('transport', 'Fictional archived transportation', 'EXPENSE', true, 24),
    ('workshop', 'Fictional Warehouse Equipment and Workshop WWWWWWWWWWWWWWW', 'EXPENSE', false, 24),
    ('legacy', 'Fictional former neighborhood utility', 'EXPENSE', true, 24),
    ('new', 'Fictional seasonal pantry', 'EXPENSE', false, 4),
    ('precise', 'Fictional small purchases', 'EXPENSE', false, 24)
  ) AS categories(slug, name, kind, archived, age)
  ON CONFLICT ("id") DO UPDATE SET "createdAt" = EXCLUDED."createdAt";

  -- The guard above admits only rows produced by the two Insights fixtures.
  DELETE FROM "Transaction" WHERE "userId" = owner_id;

  INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "source", "updatedAt")
  SELECT 'phase-e4-' || actual.slug || '-' || samples.age, owner_id, actual.kind::"TransactionType",
    actual.amount, to_char(CASE WHEN samples.age = 0 THEN today
      ELSE start_month - make_interval(months => samples.age) END, 'YYYY-MM-DD'),
    'phase-e4-' || actual.slug, 'Fictional Changes review', now()
  FROM generate_series(0, CASE scenario
    WHEN 'empty' THEN -1 WHEN 'thin' THEN 5 WHEN 'six' THEN 6 WHEN 'annual-thin' THEN 23 ELSE 24 END) AS samples(age)
  CROSS JOIN LATERAL (VALUES
    ('salary', 'INCOME', CASE
      WHEN scenario IN ('steady', 'six') THEN 3000 WHEN age = 0 THEN 875.34 WHEN age = 7 THEN 8000
      WHEN age = 10 THEN 1800 WHEN age = 14 THEN 0 WHEN age >= 13 THEN 2200 ELSE 3000 END),
    ('home', 'EXPENSE', CASE
      WHEN scenario IN ('steady', 'six') THEN 1200 WHEN age = 0 THEN 654.12 WHEN age = 1 THEN 1350
      WHEN age = 6 THEN 6200 WHEN age = 14 THEN 0 WHEN age >= 13 THEN 1100 ELSE 1200 END),
    ('transport', 'EXPENSE', CASE
      WHEN scenario IN ('steady', 'six') THEN 600 WHEN age = 0 OR age = 14 THEN 0
      WHEN age = 1 THEN 450 WHEN age >= 13 THEN 400 ELSE 600 END),
    ('workshop', 'EXPENSE', CASE WHEN scenario NOT IN ('steady', 'six') AND age = 19 THEN 123456789.01 ELSE 0 END),
    ('legacy', 'EXPENSE', CASE WHEN scenario NOT IN ('steady', 'six') AND age >= 13 AND age <> 14 THEN 85 ELSE 0 END),
    ('new', 'EXPENSE', CASE WHEN scenario NOT IN ('steady', 'six') AND age = 4 THEN 12.30 ELSE 0 END),
    ('precise', 'EXPENSE', CASE WHEN scenario NOT IN ('steady', 'six') AND age = 3 THEN 0.01 ELSE 0 END)
  ) AS actual(slug, kind, amount)
  WHERE actual.amount > 0;
END
$seed$;
COMMIT;
