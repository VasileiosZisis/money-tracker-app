-- Dedicated fictional review fixture. Provide review_subject and scenario
-- (full, limited, current, or empty) as psql variables.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('cashcontour.e2_review_subject', :'review_subject', true) \gset review_
SELECT set_config('cashcontour.e2_review_scenario', :'scenario', true) \gset review_

DO $seed$
DECLARE
  subject text := current_setting('cashcontour.e2_review_subject', true);
  scenario text := current_setting('cashcontour.e2_review_scenario', true);
  owner_id constant text := 'phase-e2-review';
  payroll constant text := 'phase-e2-review-payroll';
  spending constant text := 'phase-e2-review-spending';
  utilities constant text := 'phase-e2-review-utilities';
  today date := (clock_timestamp() AT TIME ZONE 'Europe/Chisinau')::date;
  start_month date := date_trunc('month', today);
BEGIN
  IF current_database() !~ '^cc_pgtest_[0-9a-f]{32}_fresh$'
    OR coalesce(current_setting('cashcontour.fixture_marker', true), '') !~ '^[0-9a-f]{64}$'
    OR subject !~ '^[0-9]{5,32}$' OR scenario NOT IN ('full', 'limited', 'current', 'empty')
    OR EXISTS (SELECT 1 FROM "User" WHERE "id" <> owner_id)
    OR EXISTS (SELECT 1 FROM "Account" WHERE "userId" <> owner_id OR "provider" <> 'google' OR "providerAccountId" <> subject)
    OR EXISTS (SELECT 1 FROM "Transaction" WHERE "id" !~ '^phase-e2-actual-(INCOME|EXPENSE)-([0-9]|1[0-2])$')
  THEN RAISE EXCEPTION 'Dedicated isolated Phase E2 review fixture required';
  END IF;

  INSERT INTO "User" ("id", "name", "currency", "timeZone", "hasCompletedSetup", "updatedAt")
  VALUES (owner_id, 'Cash flow fictional review', 'EUR', 'Europe/Chisinau', true, now())
  ON CONFLICT ("id") DO NOTHING;
  INSERT INTO "Account" ("id", "userId", "type", "provider", "providerAccountId")
  VALUES ('phase-e2-review-google-link', owner_id, 'oauth', 'google', subject)
  ON CONFLICT ("id") DO NOTHING;
  INSERT INTO "Category" ("id", "userId", "name", "type", "createdAt", "updatedAt")
  VALUES (payroll, owner_id, 'Fictional payroll', 'INCOME', start_month - interval '13 months', now()),
    (spending, owner_id, 'Fictional household', 'EXPENSE', start_month - interval '13 months', now())
  ON CONFLICT ("id") DO NOTHING;

  INSERT INTO "Tag" ("id", "categoryId", "name", "updatedAt")
  VALUES (utilities, spending, 'Fictional utilities', now())
  ON CONFLICT ("id") DO NOTHING;

  -- Keep the same seed rows across review scenarios. Future-date the excluded
  -- sample rows so the real account-local eligibility rules produce each state.
  INSERT INTO "Transaction" AS existing ("id", "userId", "type", "amount", "localDate", "categoryId", "tagId", "source", "updatedAt")
  SELECT 'phase-e2-actual-' || actual.kind || '-' || samples.age, owner_id, actual.kind::"TransactionType", actual.amount,
    to_char(
      CASE WHEN scenario = 'empty' OR (scenario = 'current' AND samples.age > 0) OR (scenario = 'limited' AND samples.age > 2)
        THEN start_month + make_interval(months => samples.age + 1)
        WHEN samples.age = 0 THEN today
        ELSE start_month - make_interval(months => samples.age)
      END, 'YYYY-MM-DD'),
    actual.category_id, CASE WHEN actual.kind = 'EXPENSE' THEN utilities END, 'Fictional Cash flow review', now()
  FROM (VALUES
    (12, 1180.25, 1120.15), (11, 1100.00, 1185.00), (10, 1230.25, 1305.50),
    (9, 1350.50, 1160.40), (8, 1280.00, 1380.00), (7, 1300.00, 1300.00),
    (6, 1010.00, 1420.00), (4, 1430.60, 1215.30), (3, 1160.50, 1318.90),
    (2, 1299.75, 1300.00), (1, 1165.20, 1214.10), (0, 875.34, 654.12)
  ) AS samples(age, income, expense)
  CROSS JOIN LATERAL (VALUES ('INCOME', samples.income, payroll), ('EXPENSE', samples.expense, spending))
    AS actual(kind, amount, category_id)
  ON CONFLICT ("id") DO UPDATE SET "localDate" = EXCLUDED."localDate",
    "tagId" = CASE WHEN existing."categoryId" = spending AND existing."type" = 'EXPENSE'
      THEN coalesce(existing."tagId", EXCLUDED."tagId") ELSE existing."tagId" END,
    "updatedAt" = now();
END
$seed$;
COMMIT;
