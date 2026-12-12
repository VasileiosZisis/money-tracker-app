-- Run only against the existing disposable Phase B owner-review fixture.
-- Adds a deterministic two-month batch. Reruns preserve edits to existing rows.
-- Use a fresh fixture for the same starting counts after a local month changes.
\set ON_ERROR_STOP on
BEGIN;

DO $guard$
BEGIN
  IF current_database() !~ '^cc_pgtest_[0-9a-f]{32}_fresh$'
    OR coalesce(current_setting('cashcontour.fixture_marker', true), '') !~ '^[0-9a-f]{64}$'
    OR NOT EXISTS (
      SELECT 1 FROM "User" WHERE "id" = 'phase-b-review-unbound'
        AND "hasCompletedSetup" AND "currency" = 'EUR' AND "timeZone" = 'Europe/Chisinau'
    )
  THEN
    RAISE EXCEPTION 'Use the prepared disposable Phase B owner-review fixture.';
  END IF;
END
$guard$;

SELECT 1 AS acquired FROM pg_catalog.pg_advisory_xact_lock(1128480085, pg_catalog.hashtext('phase-b-review-unbound')) \gset lock_

CREATE TEMP TABLE review_scope ON COMMIT DROP AS
SELECT "id" AS owner_id, (transaction_timestamp() AT TIME ZONE "timeZone")::date AS today
FROM "User" WHERE "id" = 'phase-b-review-unbound';

CREATE TEMP TABLE review_classification ON COMMIT DROP AS
SELECT v.*, 'c' || left(md5(r.owner_id || ':' || v.seed_key), 24) AS category_id
FROM review_scope r CROSS JOIN (VALUES
  ('groceries', 'Review groceries', 'EXPENSE', false, 30, 12, ARRAY['market','bakery','produce'], ARRAY['Market','Bakery','Produce']),
  ('housing', 'Review housing', 'EXPENSE', false, 4, 3, ARRAY['rent'], ARRAY['Rent']),
  ('utility', 'Review utilities', 'EXPENSE', false, 4, 3, ARRAY['power','water'], ARRAY['Electricity','Water']),
  ('transport', 'Review transport', 'EXPENSE', false, 4, 3, ARRAY['rail','fuel'], ARRAY['Rail','Fuel']),
  ('leisure', 'Review leisure', 'EXPENSE', false, 4, 2, ARRAY['books','cinema'], ARRAY['Books','Cinema']),
  ('health', 'Review health', 'EXPENSE', false, 3, 2, ARRAY['pharmacy'], ARRAY['Pharmacy']),
  ('commute', 'Review former commute', 'EXPENSE', true, 2, 2, ARRAY['bus'], ARRAY['Bus']),
  ('old-dining', 'Review former dining', 'EXPENSE', true, 2, 2, ARRAY['takeaway'], ARRAY['Takeaway']),
  ('salary', 'Review income', 'INCOME', false, 8, 3, ARRAY['payroll','bonus'], ARRAY['Payroll','Bonus']),
  ('freelance', 'Review freelance', 'INCOME', false, 7, 3, ARRAY['design','proofing'], ARRAY['Design','Proofreading']),
  ('refund', 'Review refunds', 'INCOME', false, 6, 3, ARRAY['refund-retail','refund-travel'], ARRAY['Retail refund','Travel refund']),
  ('interest', 'Review interest', 'INCOME', false, 6, 2, ARRAY['savings'], ARRAY['Savings interest'])
) v(seed_key, name, financial_type, archived, current_count, previous_count, sub_keys, sub_names);

INSERT INTO "Category" ("id", "userId", "name", "type", "isArchived", "updatedAt")
SELECT c.category_id, r.owner_id, c.name, c.financial_type::"TransactionType", c.archived, transaction_timestamp()
FROM review_classification c CROSS JOIN review_scope r
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Tag" ("id", "categoryId", "name", "updatedAt")
SELECT 'c' || left(md5(r.owner_id || ':' || sub.seed_key), 24), c.category_id, sub.name, transaction_timestamp()
FROM review_classification c CROSS JOIN review_scope r
CROSS JOIN LATERAL unnest(c.sub_keys, c.sub_names) AS sub(seed_key, name)
ON CONFLICT ("id") DO NOTHING;

WITH periods AS (
  SELECT r.*, periods.*
  FROM review_scope r CROSS JOIN LATERAL (VALUES
    (date_trunc('month', r.today)::date, r.today, true),
    ((date_trunc('month', r.today) - interval '1 month')::date, date_trunc('month', r.today)::date - 1, false)
  ) periods(first_day, last_day, is_current)
)
INSERT INTO "Transaction" (
  "id", "userId", "type", "amount", "localDate", "categoryId", "tagId", "source", "note", "createdAt", "updatedAt"
)
SELECT 'c' || left(md5(p.owner_id || ':history:' || to_char(p.first_day, 'YYYY-MM-DD') || ':' || c.seed_key || ':' || n), 24),
  p.owner_id, c.financial_type::"TransactionType", (300 + n * 117 + length(c.seed_key) * 13)::numeric / 100,
  to_char(p.last_day - (n - 1) % (p.last_day - p.first_day + 1), 'YYYY-MM-DD'), c.category_id,
  'c' || left(md5(p.owner_id || ':' || c.sub_keys[1 + (n - 1) % cardinality(c.sub_keys)]), 24),
  CASE
    WHEN c.seed_key = 'groceries' AND n = 1 THEN 'Review Produce Cooperative – Saturday Community Market Stall'
    WHEN n % 4 = 2 THEN NULL
    ELSE c.name || ' sample ' || lpad(n::text, 2, '0')
  END,
  CASE
    WHEN c.seed_key = 'groceries' AND n = 1 THEN 'Fictional long entry for verifying secondary text wraps and retains the complete note.'
    WHEN n % 4 = 2 THEN 'Fictional note with no Source.'
    WHEN n % 4 = 3 THEN NULL
    ELSE 'Fictional owner-review entry.'
  END,
  date_trunc('day', transaction_timestamp() AT TIME ZONE 'UTC') - interval '1 day' + n * interval '1 second',
  transaction_timestamp()
FROM periods p CROSS JOIN review_classification c
CROSS JOIN LATERAL generate_series(1, CASE WHEN p.is_current THEN c.current_count ELSE c.previous_count END) n
ON CONFLICT ("id") DO NOTHING;

SELECT left(t."localDate", 7) AS month, t."type", c."name" AS category, s."name" AS subcategory, count(*)
FROM review_scope r JOIN "Transaction" t ON t."userId" = r.owner_id
JOIN "Category" c ON t."categoryId" = c."id" AND c."userId" = r.owner_id
LEFT JOIN "Tag" s ON t."tagId" = s."id" AND s."categoryId" = c."id"
WHERE left(t."localDate", 7) IN (to_char(r.today, 'YYYY-MM'), to_char(r.today - interval '1 month', 'YYYY-MM'))
GROUP BY 1, 2, 3, 4
ORDER BY 1 DESC, 2, 3, 4;

COMMIT;
