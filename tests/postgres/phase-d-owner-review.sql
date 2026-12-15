-- Apply once to a freshly reconstructed, seeded Phase B and C owner fixture.
\set ON_ERROR_STOP on
BEGIN;

DO $guard$
BEGIN
  IF current_database() !~ '^cc_pgtest_[0-9a-f]{32}_fresh$'
    OR coalesce(current_setting('cashcontour.fixture_marker', true), '') !~ '^[0-9a-f]{64}$'
    OR NOT EXISTS (SELECT 1 FROM "BalanceAdjustment" WHERE "userId" = 'phase-b-review-unbound'
      AND "id" = 'c' || left(md5('phase-b-review-unbound:phase-c-adjustment'), 24))
  THEN RAISE EXCEPTION 'Isolated Phase B and Phase C review fixture required';
  END IF;
END
$guard$;

SELECT 1 AS acquired FROM pg_catalog.pg_advisory_xact_lock(1128480085, pg_catalog.hashtext('phase-b-review-unbound')) \gset lock_

DO $seed$
DECLARE
  owner_id text := 'phase-b-review-unbound';
  housing text := 'c' || left(md5(owner_id || ':housing'), 24);
  payroll text := 'c' || left(md5(owner_id || ':salary'), 24);
  today date := (clock_timestamp() AT TIME ZONE 'Europe/Chisinau')::date;
  month_start date := date_trunc('month', today);
  prior_month date := (month_start - interval '1 month')::date;
  generated_bill text := 'c' || left(md5(owner_id || ':phase-d-generated-bill'), 24);
  linked_income text := 'c' || left(md5(owner_id || ':phase-d-linked-income'), 24);
  skipped_bill text := 'c' || left(md5(owner_id || ':phase-d-skipped-bill'), 24);
  inactive_bill text := 'c' || left(md5(owner_id || ':phase-d-inactive-bill'), 24);
  recurring_bill text := 'c' || left(md5(owner_id || ':phase-d-recurring-bill'), 24);
  recurring_income text := 'c' || left(md5(owner_id || ':phase-d-recurring-income'), 24);
  generated_actual text := 'c' || left(md5(owner_id || ':phase-d-generated-actual'), 24);
  linked_actual text := 'c' || left(md5(owner_id || ':phase-d-linked-actual'), 24);
  past_actual text := 'c' || left(md5(owner_id || ':phase-d-past-actual'), 24);
  candidate text := 'c' || left(md5(owner_id || ':phase-d-link-candidate'), 24);
BEGIN
  IF EXISTS (SELECT 1 FROM "PlannedBill" WHERE "userId" = owner_id AND "id" = recurring_bill) THEN
    RAISE EXCEPTION 'Phase D review fixture already seeded';
  END IF;

  INSERT INTO "PlannedBill" ("id", "userId", "name", "amount", "dueDayOfMonth", "categoryId", "isActive", "source", "note", "updatedAt")
  VALUES
    (generated_bill, owner_id, 'Review internet service', 32.00, 5, housing, true, 'Fictional provider', 'Review actual amount and undo.', now()),
    (skipped_bill, owner_id, 'Review seasonal service', 14.00, 14, housing, true, NULL, NULL, now()),
    (inactive_bill, owner_id, 'Review closed service', 24.00, 8, housing, false, 'Fictional historical provider', NULL, now()),
    (recurring_bill, owner_id, 'Review household service', 20.00, 1, housing, true, 'Fictional recurring service', 'Recurring note for generation.', now());

  INSERT INTO "PlannedIncome" ("id", "userId", "name", "amount", "expectedDayOfMonth", "categoryId", "source", "updatedAt")
  VALUES
    (linked_income, owner_id, 'Review linked honorarium', 30.00, 8, payroll, 'Fictional organization', now()),
    (recurring_income, owner_id, 'Review recurring stipend', 50.00, 28, payroll, 'Fictional employer', now());

  INSERT INTO "Transaction" ("id", "userId", "type", "amount", "localDate", "categoryId", "source", "note", "updatedAt")
  VALUES
    (generated_actual, owner_id, 'EXPENSE', 33.65, today::text, housing, 'Fictional provider', 'Actual differs from current template.', now()),
    (linked_actual, owner_id, 'INCOME', 37.50, today::text, payroll, 'Fictional organization', NULL, now()),
    (past_actual, owner_id, 'EXPENSE', 23.00, (prior_month + 7)::text, housing, 'Fictional historical provider', NULL, now()),
    (candidate, owner_id, 'EXPENSE', 14.25, today::text, housing, 'Fictional manual link candidate', NULL, now());

  INSERT INTO "PlannedBillOccurrence" ("id", "userId", "plannedBillId", "month", "status", "paymentSource", "transactionId", "paidAtLocalDate", "updatedAt")
  VALUES
    ('c' || left(md5(generated_bill || ':occurrence'), 24), owner_id, generated_bill, to_char(month_start, 'YYYY-MM'),
      'PAID', 'GENERATED', generated_actual, today::text, now()),
    ('c' || left(md5(skipped_bill || ':occurrence'), 24), owner_id, skipped_bill, to_char(month_start, 'YYYY-MM'),
      'SKIPPED', NULL, NULL, NULL, now()),
    ('c' || left(md5(inactive_bill || ':occurrence'), 24), owner_id, inactive_bill, to_char(prior_month, 'YYYY-MM'),
      'PAID', 'GENERATED', past_actual, (prior_month + 7)::text, now());

  INSERT INTO "PlannedIncomeOccurrence" ("id", "userId", "plannedIncomeId", "month", "status", "paymentSource", "transactionId", "receivedAtLocalDate", "updatedAt")
  VALUES ('c' || left(md5(linked_income || ':occurrence'), 24), owner_id, linked_income, to_char(month_start, 'YYYY-MM'),
    'RECEIVED', 'LINKED', linked_actual, today::text, now());
END
$seed$;
COMMIT;
