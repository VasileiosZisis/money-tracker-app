-- Apply once to a freshly reconstructed, seeded Phase B review fixture.
\set ON_ERROR_STOP on
BEGIN;

DO $guard$
BEGIN
  IF current_database() !~ '^cc_pgtest_[0-9a-f]{32}_fresh$'
    OR coalesce(current_setting('cashcontour.fixture_marker', true), '') !~ '^[0-9a-f]{64}$'
    OR NOT EXISTS (SELECT 1 FROM "User" WHERE "id" = 'phase-b-review-unbound'
      AND "hasCompletedSetup" AND "currency" = 'EUR' AND "timeZone" = 'Europe/Chisinau')
  THEN RAISE EXCEPTION 'Isolated Phase C review fixture required';
  END IF;
END
$guard$;

SELECT 1 AS acquired FROM pg_catalog.pg_advisory_xact_lock(1128480085, pg_catalog.hashtext('phase-b-review-unbound')) \gset lock_

DO $seed$
DECLARE
  owner_id text := 'phase-b-review-unbound';
  groceries text := 'c' || left(md5(owner_id || ':groceries'), 24);
  housing text := 'c' || left(md5(owner_id || ':housing'), 24);
  income text := 'c' || left(md5(owner_id || ':salary'), 24);
  month_start date := date_trunc('month', clock_timestamp() AT TIME ZONE 'Europe/Chisinau');
  today date := (clock_timestamp() AT TIME ZONE 'Europe/Chisinau')::date;
  history_month date;
BEGIN
  IF EXISTS (SELECT 1 FROM "BalanceAdjustment" WHERE "id" = 'c' || left(md5(owner_id || ':phase-c-adjustment'), 24)) THEN
    RAISE EXCEPTION 'Phase C fixture was already seeded';
  END IF;

  -- Keep the Phase B maximum-precision example, in the future-month review case.
  UPDATE "Transaction" SET "localDate" = (month_start + interval '1 month')::date::text
  WHERE "userId" = owner_id AND "id" = 'c' || left(md5(owner_id || ':max'), 24)
    AND "source" = 'Phase B exact maximum' AND "amount" = 999999999999.99 AND "localDate" = today::text;

  FOR history_month IN SELECT date_trunc('month', d)::date
    FROM generate_series(month_start - interval '72 months', month_start - interval '2 months', interval '1 month') d
    WHERE extract(month FROM d) NOT IN (2, 8)
  LOOP
    INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "source", "updatedAt")
    VALUES ('c' || left(md5(owner_id || ':phase-c-expense:' || history_month::text), 24), owner_id,
      'EXPENSE', 325.27 + extract(month FROM history_month) * 11.85, (history_month + 4)::text,
      groceries, 'Fictional multi-year expenses', now());
    IF history_month >= month_start - interval '64 months' THEN
      INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "source", "updatedAt")
      VALUES ('c' || left(md5(owner_id || ':phase-c-income:' || history_month::text), 24), owner_id,
        'INCOME', 510.50 + extract(month FROM history_month) * 9.10, (history_month + 10)::text,
        income, 'Fictional multi-year income', now());
    END IF;
  END LOOP;

  INSERT INTO "BalanceAdjustment" ("id", "userId", "amount", "effectiveMonth", "note", "updatedAt")
  VALUES ('c' || left(md5(owner_id || ':phase-c-adjustment'), 24), owner_id, 420.00,
    to_char(month_start - interval '31 months', 'YYYY-MM'), 'Review opening balance', now());

  INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "source", "updatedAt")
  VALUES
    ('c' || left(md5(owner_id || ':phase-c-no-subcategory'), 24), owner_id,
      'EXPENSE', 54.33, today::text, groceries, 'Review entry without a subcategory', now()),
    ('c' || left(md5(owner_id || ':phase-c-extra-income'), 24), owner_id,
      'INCOME', 500.00, today::text, income, 'Fictional supplementary income', now());

  INSERT INTO "PlannedBill" ("id", "userId", "name", "amount", "dueDayOfMonth", "categoryId", "updatedAt")
  VALUES ('c' || left(md5(owner_id || ':phase-c-bill'), 24), owner_id, 'Review home insurance', 240.00, 9, housing, now());
  INSERT INTO "PlannedIncome" ("id", "userId", "name", "amount", "expectedDayOfMonth", "categoryId", "updatedAt")
  VALUES ('c' || left(md5(owner_id || ':phase-c-income-plan'), 24), owner_id, 'Review expected rebate', 150.00, 23, income, now());
  UPDATE "PlannedIncome" SET "amount" = 1400.00, "updatedAt" = now()
  WHERE "userId" = owner_id AND "id" = 'c' || left(md5(owner_id || ':planned-income'), 24)
    AND "name" = 'Review monthly payroll' AND "amount" = 1800.00;

  INSERT INTO "User" ("id", "name", "currency", "timeZone", "hasCompletedSetup", "updatedAt")
  VALUES ('phase-c-empty-qa', 'Fictional empty account', 'EUR', 'Europe/Chisinau', true, now())
  ON CONFLICT ("id") DO NOTHING;
END
$seed$;
COMMIT;
