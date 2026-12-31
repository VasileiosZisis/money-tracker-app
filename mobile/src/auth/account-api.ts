import type { fetch } from "expo/fetch";
import type {
  MonthlyPlan, MonthlyPlanQuery, Plan, PlanCandidate, PlanCandidateQuery, PlanDetailQuery,
  PlanMutation, PlanStatus, Template, TemplateQuery,
} from "./planning-contract";
import { balanceRanges, type Adjustment, type AdjustmentInput, type BalanceRange } from "./dashboard-contract";
import type { CsvConfirmInput, CsvFinalReview, CsvOutcome, CsvPreview, CsvPreviewInput, CsvReviewInput } from "./csv-contract";

export type AccountPreferences = {
  currency: string;
  timeZone: string | null;
  hasCompletedSetup: boolean;
  setupStatus: "SETUP_REQUIRED" | "TIME_ZONE_REQUIRED" | "COMPLETE";
  localDate: string | null;
  currentMonth: string | null;
};

export type TimeZoneSettings = { timeZone: string; revision: string; choices: string[] };

export type TransactionType = "INCOME" | "EXPENSE";
export type Subcategory = { id: string; name: string };
type CategoryRef = Subcategory & { type: TransactionType; isArchived: boolean };
export type Category = CategoryRef & { subcategories: Subcategory[] };
export type Dashboard = { month: string; localDate: string; currency: string; actualIncome: string; actualExpense: string; netLeft: string };
export type Transaction = {
  id: string; type: TransactionType; amount: string; localDate: string; category: CategoryRef;
  subcategory: Subcategory | null; source: string | null; note: string | null;
};
export type TransactionDetail = Transaction & {
  revision: string; deletionRevision: string;
  planned: {
    type: "BILL" | "INCOME"; id: string; name: string; month: string; paymentSource: "GENERATED" | "LINKED" | null;
  }[];
};
export type CategoryDetail = Category & { revision: string };
export type TransactionPage = { month: string; currency: string; items: Transaction[]; nextCursor: string | null };
export type TransactionFilters = {
  month?: string; type?: TransactionType; categoryId?: string; subcategoryId?: string; withoutSubcategory?: "true"; cursor?: string;
};
export type InsightsQuery = {
  period?: 3 | 6 | 12; categoryId?: string; changeWindow?: 1 | 3 | 6; changeMonth?: string;
};
export type ExpenseInput = {
  type: TransactionType; amount: string; localDate: string; categoryId: string;
  subcategoryId: string | null; source: string | null; note: string | null;
};
export type FinanceMutation =
  | PlanMutation
  | { operation: "transaction.update"; id: string; revision: string; input: ExpenseInput }
  | { operation: "transaction.delete"; id: string; revision: string }
  | { operation: "category.create"; input: { name: string; type: TransactionType; subcategoryNames: string[] } }
  | { operation: "category.update"; id: string; revision: string; name?: string; renamed: Subcategory[]; added: string[]; removed: string[] }
  | { operation: "category.lifecycle"; id: string; revision: string; archived: boolean }
  | { operation: "adjustment.create"; input: AdjustmentInput }
  | { operation: "adjustment.update"; id: string; revision: string; input: AdjustmentInput }
  | { operation: "adjustment.delete"; id: string; revision: string };
export type FinanceMutationOperation = FinanceMutation["operation"];

type Challenge = { challengeId: string; nonce: string; expiresAt: string };
export type Tokens = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

const errorCodes = [
  "GOOGLE_AUTH_FAILED", "WEB_ACCOUNT_REQUIRED", "UNAUTHENTICATED", "RATE_LIMITED", "TEMPORARILY_UNAVAILABLE",
  "SETUP_REQUIRED", "INVALID_CURSOR", "VALIDATION_FAILED", "IDEMPOTENCY_CONFLICT",
  "STALE_RECORD", "RECORD_NOT_FOUND", "INVALID_REQUEST",
  "EXPORT_TOO_LARGE", "REQUEST_TOO_LARGE", "UNSUPPORTED_MEDIA_TYPE", "CSV_IMPORT_CONFLICT",
] as const;
type ErrorCode = typeof errorCodes[number] | "NETWORK" | "INVALID_RESPONSE";

export class AccountApiError extends Error {
  constructor(
    readonly code: ErrorCode, readonly status?: number, readonly retryAfterSeconds?: number,
    readonly fieldErrors?: Partial<Record<keyof ExpenseInput | "name" | "transaction" | "renamed" | "added" | "removed" | "subcategoryNames" | "effectiveMonth" | "day" | "csv", string>>,
  ) {
    super(code);
  }
}

function expenseFields(value: unknown) {
  const messages: NonNullable<AccountApiError["fieldErrors"]> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return messages;
  const fields = value as Record<string, unknown>;
  for (const field of ["type", "amount", "localDate", "categoryId", "subcategoryId", "source", "note",
    "name", "transaction", "renamed", "added", "removed", "subcategoryNames", "effectiveMonth", "day", "csv"] as const) {
    const list = fields[field];
    if (Array.isArray(list) && typeof list[0] === "string" && list[0].length <= 180) messages[field] = list[0];
  }
  return messages;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new AccountApiError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}

function csvOutcome(value: unknown): CsvOutcome {
  const { status, importedCount, skippedDuplicateCount, createdCategoryCount, createdSubcategoryCount, importedMonth } = object(value);
  if (status === "closed") return { status };
  const count = (input: unknown): input is number => typeof input === "number" && Number.isSafeInteger(input) && input >= 0 && input <= 10_000;
  if (status !== "recorded" || !count(importedCount) || !count(skippedDuplicateCount) ||
      !count(createdCategoryCount) || !count(createdSubcategoryCount) || importedCount + skippedDuplicateCount > 10_000 ||
      !(importedCount === 0 ? importedMonth === null : typeof importedMonth === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(importedMonth))) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return { status, importedCount, skippedDuplicateCount, createdCategoryCount, createdSubcategoryCount,
    importedMonth: importedMonth as string | null };
}

const isStringMatching = (value: unknown, pattern: RegExp): value is string =>
  typeof value === "string" && pattern.test(value);
const isInstant = (value: unknown): value is string =>
  isStringMatching(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/) && Number.isFinite(Date.parse(value));

export function isRefreshToken(value: unknown): value is string {
  return isStringMatching(value, /^mr1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/);
}

function tokens(value: unknown): Tokens {
  const { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt } = object(value);
  if (!isStringMatching(accessToken, /^ma1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/) ||
      !isRefreshToken(refreshToken) || !isInstant(accessTokenExpiresAt) || !isInstant(refreshTokenExpiresAt)) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt };
}

function challenge(value: unknown): Challenge {
  const { challengeId, nonce, expiresAt } = object(value);
  if (!isStringMatching(challengeId, /^mc1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/) ||
      !isStringMatching(nonce, /^[a-f0-9]{64}$/) || !isInstant(expiresAt)) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return { challengeId, nonce, expiresAt };
}

function preferences(value: unknown): AccountPreferences {
  const { currency, timeZone, hasCompletedSetup, setupStatus, localDate, currentMonth } = object(value);
  if (!isStringMatching(currency, /^[A-Z]{3}$/) || typeof hasCompletedSetup !== "boolean" ||
      (timeZone !== null && (typeof timeZone !== "string" || !timeZone)) ||
      setupStatus !== (!hasCompletedSetup ? "SETUP_REQUIRED" : timeZone === null ? "TIME_ZONE_REQUIRED" : "COMPLETE") ||
      (timeZone === null
        ? localDate !== null || currentMonth !== null
        : !isStringMatching(localDate, /^\d{4}-\d{2}-\d{2}$/) || currentMonth !== localDate.slice(0, 7))) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return {
    currency, timeZone, hasCompletedSetup,
    setupStatus: !hasCompletedSetup ? "SETUP_REQUIRED" : timeZone === null ? "TIME_ZONE_REQUIRED" : "COMPLETE",
    localDate: localDate as string | null,
    currentMonth: currentMonth as string | null,
  };
}

const monthFormat = /^\d{4}-(0[1-9]|1[0-2])$/;
const dateFormat = /^\d{4}-\d{2}-\d{2}$/;
const currencyFormat = /^[A-Z]{3}$/;
const positiveMoneyFormat = /^\d+\.\d{2}$/;
const revisionFormat = /^[a-f0-9]{64}$/;
const recordIdFormat = /^[A-Za-z0-9_-]{1,256}$/;

function string(value: unknown, pattern?: RegExp): string {
  if (typeof value !== "string" || (pattern && !pattern.test(value))) throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function transactionType(value: unknown): TransactionType {
  if (value !== "INCOME" && value !== "EXPENSE") throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function subcategory(value: unknown): Subcategory {
  const { id, name } = object(value);
  return { id: string(id), name: string(name) };
}

function categoryRef(value: unknown): CategoryRef {
  const { type, isArchived } = object(value);
  if (typeof isArchived !== "boolean") throw new AccountApiError("INVALID_RESPONSE");
  return { ...subcategory(value), type: transactionType(type), isArchived };
}

function category(value: unknown): Category {
  return { ...categoryRef(value), subcategories: array(object(value).subcategories).map(subcategory) };
}

function nullableString(value: unknown) {
  return value === null ? null : string(value);
}

function planBoolean(value: unknown) {
  if (typeof value !== "boolean") throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function planInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new AccountApiError("INVALID_RESPONSE");
  }
  return value;
}

function planPage<T>(value: unknown, parse: (value: unknown) => T) {
  const page = object(value);
  return { currency: string(page.currency, currencyFormat), items: array(page.items).map(parse),
    snapshotRevision: string(page.snapshotRevision, revisionFormat),
    nextPage: page.nextPage === null ? null : planInteger(page.nextPage, 1) };
}

function plan(value: unknown): Plan {
  const row = object(value);
  if (row.type !== "BILL" && row.type !== "INCOME") throw new AccountApiError("INVALID_RESPONSE");
  return {
    id: string(row.id, recordIdFormat), type: row.type, amount: string(row.amount, positiveMoneyFormat),
    day: planInteger(row.day, 1, 28), name: string(row.name), isActive: planBoolean(row.isActive),
    category: categoryRef(row.category), subcategory: row.subcategory === null ? null : subcategory(row.subcategory),
    source: nullableString(row.source), note: nullableString(row.note), revision: string(row.revision, revisionFormat),
  };
}

function planTemplate(value: unknown): Template {
  const row = object(value);
  return { ...plan(row), occurrenceCount: planInteger(row.occurrenceCount, 0), lifecycleRevision: string(row.lifecycleRevision, revisionFormat) };
}

function planOccurrence(value: unknown): MonthlyPlan["occurrence"] {
  if (value === null) return null;
  const row = object(value);
  const { origin } = row;
  if (origin !== null && origin !== "LINKED" && origin !== "GENERATED") throw new AccountApiError("INVALID_RESPONSE");
  const actual = row.transaction === null ? null : object(row.transaction);
  return { id: string(row.id, recordIdFormat), origin, transaction: actual && {
    id: string(actual.id, recordIdFormat), amount: string(actual.amount, positiveMoneyFormat),
    localDate: string(actual.localDate, dateFormat), category: nullableString(actual.category),
    subcategory: nullableString(actual.subcategory), source: nullableString(actual.source), note: nullableString(actual.note),
  } };
}

function monthlyPlan(value: unknown): MonthlyPlan {
  const row = object(value);
  const status = string(row.status, /^(upcoming|due-today|overdue|passed|paid|received|skipped|unavailable)$/) as PlanStatus;
  return { ...plan(row), status, month: string(row.month, monthFormat), scheduledDate: string(row.scheduledDate, dateFormat),
    defaultActualDate: string(row.defaultActualDate, dateFormat), monthRevision: string(row.monthRevision, revisionFormat),
    canHandle: planBoolean(row.canHandle), canUndo: planBoolean(row.canUndo), occurrence: planOccurrence(row.occurrence) };
}

function planCandidate(value: unknown): PlanCandidate {
  const row = object(value);
  return { id: string(row.id, recordIdFormat), amount: string(row.amount, positiveMoneyFormat),
    localDate: string(row.localDate, dateFormat), source: nullableString(row.source), category: string(row.category),
    subcategory: nullableString(row.subcategory), revision: string(row.revision, revisionFormat),
    sameAmount: planBoolean(row.sameAmount), sameCategory: planBoolean(row.sameCategory), sameSubcategory: planBoolean(row.sameSubcategory) };
}

function transaction(value: unknown): Transaction {
  const row = object(value);
  return {
    id: string(row.id), type: transactionType(row.type),
    amount: string(row.amount, positiveMoneyFormat), localDate: string(row.localDate, dateFormat),
    category: categoryRef(row.category), subcategory: row.subcategory === null ? null : subcategory(row.subcategory),
    source: row.source === null ? null : string(row.source), note: row.note === null ? null : string(row.note),
  };
}

function transactionDetail(value: unknown): TransactionDetail {
  const row = object(value);
  return {
    ...transaction(row), revision: string(row.revision, revisionFormat), deletionRevision: string(row.deletionRevision, revisionFormat),
    planned: array(row.planned).map((value) => {
      const { type, id, name, month, paymentSource } = object(value);
      if (type !== "BILL" && type !== "INCOME") throw new AccountApiError("INVALID_RESPONSE");
      if (paymentSource !== null && paymentSource !== "GENERATED" && paymentSource !== "LINKED") {
        throw new AccountApiError("INVALID_RESPONSE");
      }
      return { type, id: string(id, recordIdFormat), name: string(name), month: string(month, monthFormat), paymentSource };
    }),
  };
}

function dashboard(value: unknown): Dashboard {
  const data = object(value);
  return {
    month: string(data.month, monthFormat),
    localDate: string(data.localDate, dateFormat),
    currency: string(data.currency, currencyFormat),
    actualIncome: string(data.actualIncome, positiveMoneyFormat),
    actualExpense: string(data.actualExpense, positiveMoneyFormat),
    netLeft: string(data.netLeft, /^-?\d+\.\d{2}$/),
  };
}

function choice<T extends string | number>(value: unknown, options: readonly T[]): T {
  const found = options.find((option) => option === value);
  if (found === undefined) throw new AccountApiError("INVALID_RESPONSE");
  return found;
}

function integer(value: unknown, max = 31) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

const money = (value: unknown) => string(value, /^-?\d+\.\d{2}$/);
const percent = (value: unknown) => string(value, /^-?\d+\.\d$/);
const nullable = <T>(value: unknown, read: (raw: unknown) => T) => value === null ? null : read(value);
const monthKey = (value: unknown) => string(value, monthFormat);
const stableId = (value: unknown) => string(value, recordIdFormat);
const exactPace = (value: unknown) => string(value, /^\d+\.\d{4}$/);

const insightDecimal = (value: unknown) => string(value, /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i);

function insightFlag(value: unknown) {
  if (typeof value !== "boolean") throw new AccountApiError("INVALID_RESPONSE");
  return value;
}

function insightRange(value: unknown) {
  const row = object(value);
  return { startMonth: monthKey(row.startMonth), endMonth: monthKey(row.endMonth) };
}

function insightCategory(value: unknown) {
  const row = object(value);
  return { categoryId: stableId(row.categoryId), categoryName: string(row.categoryName), isArchived: insightFlag(row.isArchived) };
}

function insights(value: unknown) {
  const data = object(value);
  const selection = object(data.selection);
  const history = object(data.history);
  const monthly = object(data.monthlyResult);
  const consistency = object(data.consistency);
  const composition = object(data.composition);
  const drivers = object(data.drivers);
  const unusual = object(data.unusualMonths);
  const annual = object(data.yearOverYear);
  const localDate = string(data.localDate, dateFormat);
  const currentMonth = monthKey(data.currentMonth);
  if (!localDate.startsWith(currentMonth + "-")) throw new AccountApiError("INVALID_RESPONSE");
  const windowSize = (input: unknown) => choice(input, [1, 3, 6]);
  function consistencyMetric(value: unknown) {
    const row = object(value);
    return { typical: insightDecimal(row.typical), minimum: insightDecimal(row.minimum), maximum: insightDecimal(row.maximum),
      lowerQuartile: insightDecimal(row.lowerQuartile), upperQuartile: insightDecimal(row.upperQuartile),
      variationPercent: nullable(row.variationPercent, insightDecimal),
      variationLevel: choice(row.variationLevel, ["LOW", "MODERATE", "HIGH", "INTERMITTENT", "NO_ACTIVITY"]) };
  }
  function annualMetric(value: unknown) {
    const row = object(value);
    return { previousTotal: insightDecimal(row.previousTotal), recentTotal: insightDecimal(row.recentTotal),
      change: insightDecimal(row.change), changePercent: nullable(row.changePercent, insightDecimal) };
  }
  return {
    currency: string(data.currency, currencyFormat), localDate, currentMonth,
    selection: { period: choice(selection.period, [3, 6, 12]), selectedCategoryId: nullable(selection.selectedCategoryId, stableId),
      changeWindow: nullable(selection.changeWindow, windowSize), changeMonth: nullable(selection.changeMonth, monthKey) },
    history: { requestedRange: insightRange(history.requestedRange), coveredRange: nullable(history.coveredRange, insightRange),
      completedMonthCount: integer(history.completedMonthCount, 12) },
    expenseCategories: array(data.expenseCategories).map((value) => {
      const row = object(value);
      return { id: stableId(row.id), name: string(row.name), isArchived: insightFlag(row.isArchived) };
    }),
    monthlyResult: {
      months: array(monthly.months).map((value) => {
        const row = object(value);
        return { month: monthKey(row.month), totalIncome: money(row.totalIncome), totalExpenses: money(row.totalExpenses),
          result: money(row.result), isCurrentMonth: insightFlag(row.isCurrentMonth) };
      }),
      typicalMonthlyResult: nullable(monthly.typicalMonthlyResult, money), breakEvenGap: nullable(monthly.breakEvenGap, money),
      positiveMonthCount: integer(monthly.positiveMonthCount, 12), negativeMonthCount: integer(monthly.negativeMonthCount, 12),
      breakEvenMonthCount: integer(monthly.breakEvenMonthCount, 12), completedMonthCount: integer(monthly.completedMonthCount, 12),
      hasLimitedHistory: insightFlag(monthly.hasLimitedHistory),
    },
    consistency: {
      completedMonthCount: integer(consistency.completedMonthCount, 12), hasSufficientHistory: insightFlag(consistency.hasSufficientHistory),
      income: nullable(consistency.income, consistencyMetric), expenses: nullable(consistency.expenses, consistencyMetric),
      negativeResults: nullable(consistency.negativeResults, (value) => {
        const row = object(value);
        return { totalMonthCount: integer(row.totalMonthCount, 12), belowTypicalIncomeOnlyCount: integer(row.belowTypicalIncomeOnlyCount, 12),
          aboveTypicalSpendingOnlyCount: integer(row.aboveTypicalSpendingOnlyCount, 12), bothCount: integer(row.bothCount, 12),
          neitherCount: integer(row.neitherCount, 12) };
      }),
    },
    composition: { totalExpenses: money(composition.totalExpenses), categories: array(composition.categories).map((value) => ({
      ...insightCategory(value), total: money(object(value).total), sharePercent: percent(object(value).sharePercent),
    })) },
    categoryTrend: nullable(data.categoryTrend, (value) => {
      const row = object(value);
      return { typicalSpending: nullable(row.typicalSpending, money), currentMonthSpending: money(row.currentMonthSpending),
        differenceFromTypical: nullable(row.differenceFromTypical, money), completedMonthCount: integer(row.completedMonthCount, 12),
        hasLimitedHistory: insightFlag(row.hasLimitedHistory), hasCategorySpending: insightFlag(row.hasCategorySpending),
        months: array(row.months).map((value) => {
          const point = object(value);
          return { month: monthKey(point.month), categorySpending: money(point.categorySpending), totalExpenses: money(point.totalExpenses),
            actualNet: money(point.actualNet), isCurrentMonth: insightFlag(point.isCurrentMonth) };
        }) };
    }),
    drivers: {
      availableWindows: array(drivers.availableWindows).map(windowSize), window: nullable(drivers.window, windowSize),
      availableTargetMonths: array(drivers.availableTargetMonths).map(monthKey), selectedTargetMonth: nullable(drivers.selectedTargetMonth, monthKey),
      previousStartMonth: nullable(drivers.previousStartMonth, monthKey), previousEndMonth: nullable(drivers.previousEndMonth, monthKey),
      recentStartMonth: nullable(drivers.recentStartMonth, monthKey), recentEndMonth: nullable(drivers.recentEndMonth, monthKey),
      previousMonthlyAverage: nullable(drivers.previousMonthlyAverage, insightDecimal), recentMonthlyAverage: nullable(drivers.recentMonthlyAverage, insightDecimal),
      averageMonthlyChange: nullable(drivers.averageMonthlyChange, insightDecimal), hasExpenseActivity: insightFlag(drivers.hasExpenseActivity),
      categories: array(drivers.categories).map((value) => {
        const row = object(value);
        return { ...insightCategory(row), previousMonthlyAverage: insightDecimal(row.previousMonthlyAverage),
          recentMonthlyAverage: insightDecimal(row.recentMonthlyAverage), change: insightDecimal(row.change),
          contributionPercent: nullable(row.contributionPercent, percent) };
      }),
    },
    unusualMonths: {
      completedMonthCount: integer(unusual.completedMonthCount, 12), minimumHistoryMonthCount: integer(unusual.minimumHistoryMonthCount, 12),
      hasSufficientHistory: insightFlag(unusual.hasSufficientHistory), months: array(unusual.months).map((value) => {
        const group = object(value);
        return { month: monthKey(group.month), observations: array(group.observations).map((value) => {
          const row = object(value);
          return { id: string(row.id), month: monthKey(row.month), metric: choice(row.metric, ["TOTAL_EXPENSES", "INCOME", "MONTHLY_RESULT", "CATEGORY_EXPENSES"]),
            direction: choice(row.direction, ["HIGH", "LOW"]), actual: insightDecimal(row.actual), typical: insightDecimal(row.typical),
            categoryId: nullable(row.categoryId, stableId), categoryName: nullable(row.categoryName, string), isArchivedCategory: insightFlag(row.isArchivedCategory) };
        }) };
      }),
    },
    yearOverYear: {
      completedMonthCount: integer(annual.completedMonthCount, 24), minimumHistoryMonthCount: integer(annual.minimumHistoryMonthCount, 24),
      hasSufficientHistory: insightFlag(annual.hasSufficientHistory), previousStartMonth: monthKey(annual.previousStartMonth),
      previousEndMonth: monthKey(annual.previousEndMonth), recentStartMonth: monthKey(annual.recentStartMonth), recentEndMonth: monthKey(annual.recentEndMonth),
      income: nullable(annual.income, annualMetric), expenses: nullable(annual.expenses, annualMetric), result: nullable(annual.result, annualMetric),
      categories: array(annual.categories).map((value) => ({ ...insightCategory(value), ...annualMetric(value),
        hasPartialHistory: insightFlag(object(value).hasPartialHistory) })),
    },
  };
}

export type InsightsData = ReturnType<typeof insights>;

function pendingPlans(value: unknown) {
  const group = object(value);
  return {
    state: choice(group.state, ["no-active-plans", "all-handled", "pending"]),
    total: money(group.total),
    items: array(group.items).map((value) => {
      const row = object(value);
      return {
        id: stableId(row.id), category: string(row.category), name: string(row.name), subcategory: nullable(row.subcategory, string),
        localDate: string(row.localDate, dateFormat), amount: money(row.amount),
        status: choice(row.status, ["upcoming", "due-today", "overdue", "passed"]),
      };
    }),
  };
}

function dashboardMonth(value: unknown) {
  const data = object(value);
  const forecast = object(data.forecast);
  const pace = object(data.pace);
  const realization = object(data.realization);
  return {
    ...dashboard(data),
    requestedMonth: nullable(data.requestedMonth, monthKey),
    monthRelation: choice(data.monthRelation, ["past", "current", "future"]),
    elapsedDays: integer(data.elapsedDays), remainingDays: integer(data.remainingDays), daysInMonth: integer(data.daysInMonth),
    cashflow: array(data.cashflow).map((point) => {
      const row = object(point);
      return { day: integer(row.day), income: money(row.income), expense: nullable(row.expense, money) };
    }),
    spending: array(data.spending).map((value) => {
      function spendingRow(value: unknown) {
        const row = object(value);
        return { id: nullable(row.id, stableId), name: string(row.name), amount: money(row.amount), share: percent(row.share) };
      }
      return { ...spendingRow(value), subcategories: array(object(value).subcategories).map((child) => {
        const { drillable } = object(child);
        if (typeof drillable !== "boolean") throw new AccountApiError("INVALID_RESPONSE");
        return { ...spendingRow(child), drillable };
      }) };
    }),
    forecast: {
      incomeSoFar: money(forecast.incomeSoFar), expenseSoFar: money(forecast.expenseSoFar),
      pendingPlannedIncome: money(forecast.pendingPlannedIncome), projectedNet: money(forecast.projectedNet),
      remainingSpend: money(forecast.remainingSpend), safeToSpend: money(forecast.safeToSpend),
      dailySafeSpend: money(forecast.dailySafeSpend), dailyDays: integer(forecast.dailyDays),
      weeklySafeSpend: money(forecast.weeklySafeSpend), weeklyDays: integer(forecast.weeklyDays, 7),
      confidence: choice(forecast.confidence, ["low", "medium", "high"]),
      source: choice(forecast.source, ["trailing-history", "current-month-run-rate", "none"]),
      monthsUsed: array(forecast.monthsUsed).map(monthKey),
    },
    pace: {
      direction: choice(pace.direction, ["above", "below", "on-pace", "unavailable"]),
      current: exactPace(pace.current), usual: nullable(pace.usual, exactPace), difference: nullable(pace.difference, percent),
    },
    realization: {
      status: choice(realization.status, ["unavailable", "not-started", "in-progress", "under-realized", "complete"]),
      actual: money(realization.actual), planned: money(realization.planned), percentage: nullable(realization.percentage, percent),
    },
    attention: array(data.attention).map((value) => {
      const row = object(value);
      return { type: string(row.type), title: string(row.title), description: string(row.description),
        tone: choice(row.tone, ["danger", "warning", "info", "success"]),
        plan: row.plan === undefined ? undefined : {
          type: choice(object(row.plan).type, ["BILL", "INCOME"]), id: string(object(row.plan).id, recordIdFormat),
        } };
    }),
    plannedBills: pendingPlans(data.plannedBills), plannedIncome: pendingPlans(data.plannedIncome),
    recent: array(data.recent).map((value) => {
      const row = object(value);
      return {
        id: stableId(row.id), type: transactionType(row.type), localDate: string(row.localDate, dateFormat),
        category: string(row.category), subcategory: nullable(row.subcategory, string), amount: money(row.amount), source: nullable(row.source, string),
      };
    }),
  };
}

function dashboardBalance(value: unknown) {
  const data = object(value);
  if (typeof data.hasActivityInPeriod !== "boolean") throw new AccountApiError("INVALID_RESPONSE");
  const selection = object(data.selection);
  const optional = (value: unknown) => value === undefined ? undefined : string(value);
  return {
    currency: string(data.currency, currencyFormat), localDate: string(data.localDate, dateFormat),
    selection: {
      balanceRange: choice(selection.balanceRange, balanceRanges.map(([key]) => key)),
      balanceMode: selection.balanceMode === undefined ? undefined : choice(selection.balanceMode, ["months", "years"]),
      balanceStart: optional(selection.balanceStart), balanceEnd: optional(selection.balanceEnd),
    },
    period: nullable(data.period, (value) => {
      const row = object(value);
      return { startMonth: monthKey(row.startMonth), endMonth: monthKey(row.endMonth) };
    }),
    earliestActivityMonth: nullable(data.earliestActivityMonth, monthKey),
    latestCompletedMonth: monthKey(data.latestCompletedMonth),
    validationError: nullable(data.validationError, string),
    hasActivityInPeriod: data.hasActivityInPeriod,
    emptyReason: nullable(data.emptyReason, (value) => choice(value, ["NO_COMPLETED_HISTORY", "NO_COMPLETED_PERIOD"])),
    summary: nullable(data.summary, (value) => {
      const row = object(value);
      return {
        startingBalance: money(row.startingBalance), netChange: money(row.netChange), endingBalance: money(row.endingBalance),
        points: array(row.points).map((value) => {
          const point = object(value);
          return { month: monthKey(point.month), amount: money(point.amount) };
        }),
      };
    }),
  };
}

export type DashboardMonthData = ReturnType<typeof dashboardMonth>;
export type DashboardBalanceData = ReturnType<typeof dashboardBalance>;

function adjustments(value: unknown) {
  const data = object(value);
  return {
    currency: string(data.currency, currencyFormat), localDate: string(data.localDate, dateFormat),
    items: array(data.items).map((value): Adjustment => {
      const row = object(value);
      return { id: stableId(row.id), revision: string(row.revision, revisionFormat),
        amount: money(row.amount), effectiveMonth: monthKey(row.effectiveMonth), note: nullable(row.note, string) };
    }),
  };
}

function transactionPage(value: unknown): TransactionPage {
  const data = object(value);
  return {
    month: string(data.month, monthFormat),
    currency: string(data.currency, currencyFormat),
    nextCursor: data.nextCursor === null ? null : string(data.nextCursor),
    items: array(data.items).map(transaction),
  };
}

function withQuery(path: string, values: Readonly<Record<string, string | undefined>>) {
  const fields = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined) fields.set(key, value);
  const query = fields.toString();
  return query ? path + "?" + query : path;
}

export function createAccountApi(origin: string, fetchRequest: typeof fetch) {
  async function request(path: string, signal?: AbortSignal, body?: Record<string, unknown> | Uint8Array,
    accessToken?: string, sessionSignal?: AbortSignal, idempotencyKey?: string, successStatus = 200, method = body ? "POST" : "GET",
    format: "json" | "csv" = "json") {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted || sessionSignal?.aborted) abort();
    signal?.addEventListener("abort", abort);
    sessionSignal?.addEventListener("abort", abort);
    const timeout = setTimeout(abort, 30_000);
    try {
      const response = await fetchRequest(origin + "/api/v1/" + path, {
        method,
        headers: {
          Accept: format === "csv" ? "text/csv" : "application/json",
          ...(body && { "Content-Type": body instanceof Uint8Array ? "application/octet-stream" : "application/json" }),
          ...(accessToken && { Authorization: "Bearer " + accessToken }),
          ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
        },
        credentials: "omit",
        redirect: "error",
        body: body instanceof Uint8Array ? Uint8Array.from(body).buffer : body && JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.status === 204) return null;
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const knownCode = errorCodes.find((code) => code === payload?.error?.code);
        const retryAfter = Number(response.headers.get("Retry-After"));
        throw new AccountApiError(
          knownCode ?? "INVALID_RESPONSE", response.status,
          Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
          knownCode === "VALIDATION_FAILED" ? expenseFields(payload?.error?.fieldErrors) : undefined,
        );
      }
      const expectedFormat = format === "csv" ? /^text\/csv\b/i : /^application\/json\b/i;
      if (response.status !== successStatus || !expectedFormat.test(response.headers.get("Content-Type") ?? "")) {
        throw new AccountApiError("INVALID_RESPONSE", response.status);
      }
      if (format === "csv") {
        const reader = response.body?.getReader();
        if (!reader) throw new AccountApiError("INVALID_RESPONSE");
        const chunks: Uint8Array[] = [];
        let length = 0;
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) return { chunks, length };
            length += chunk.value.byteLength;
            if (length > 64 * 1024 * 1024) {
              void reader.cancel().catch(() => {});
              throw new AccountApiError("EXPORT_TOO_LARGE");
            }
            chunks.push(chunk.value);
          }
        } finally { reader.releaseLock(); }
      }
      return object(await response.json()).data;
    } catch (error) {
      if (error instanceof AccountApiError) throw error;
      throw new AccountApiError("NETWORK");
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      sessionSignal?.removeEventListener("abort", abort);
    }
  }

  function recordPath(path: string, id: string) {
    return path + "/" + string(id, recordIdFormat);
  }

  async function mutation(input: FinanceMutation, key: string, token: string, sessionSignal: AbortSignal) {
    let path: string;
    let body: Record<string, unknown>;
    let method = "POST";
    let status = 200;
    switch (input.operation) {
      case "plan.create":
        status = 201;
        // The plan operations share one versioned transport.
        path = "planned";
        body = input;
        break;
      case "plan.update":
      case "plan.lifecycle":
      case "plan.delete":
      case "plan.generate":
      case "plan.link":
      case "plan.skip":
      case "plan.undo":
        path = "planned";
        body = input;
        break;
      case "transaction.update":
        path = recordPath("transactions", input.id);
        method = "PATCH";
        body = { revision: input.revision, transaction: input.input };
        break;
      case "transaction.delete":
        path = recordPath("transactions", input.id);
        method = "DELETE";
        body = { revision: input.revision };
        break;
      case "category.create":
        path = "categories";
        status = 201;
        body = input.input;
        break;
      case "category.update":
        path = recordPath("categories", input.id);
        method = "PATCH";
        body = { revision: input.revision, name: input.name, renamed: input.renamed, added: input.added, removed: input.removed };
        break;
      case "category.lifecycle":
        path = recordPath("categories", input.id) + "/lifecycle";
        body = { revision: input.revision, archived: input.archived };
        break;
      case "adjustment.create":
        path = "balance-adjustments";
        status = 201;
        body = input.input;
        break;
      case "adjustment.update":
        path = recordPath("balance-adjustments", input.id);
        method = "PATCH";
        body = { revision: input.revision, adjustment: input.input };
        break;
      case "adjustment.delete":
        path = recordPath("balance-adjustments", input.id);
        method = "DELETE";
        body = { revision: input.revision };
        break;
    }
    return { id: string(object(await request(path, undefined, body, token, sessionSignal, key, status, method)).id, recordIdFormat) };
  }

  async function reconcile(path: string, body: Record<string, unknown>, key: string, accessToken: string, sessionSignal: AbortSignal) {
    const value = object(await request(path, undefined, body, accessToken, sessionSignal, key));
    if (value.status === "closed") return { status: "closed" } as const;
    if (value.status === "recorded") return { status: "recorded", id: string(value.id, recordIdFormat) } as const;
    throw new AccountApiError("INVALID_RESPONSE");
  }

  return {
    async challenge(signal: AbortSignal) {
      return challenge(await request("auth/google/challenge", signal, {}));
    },
    async exchange(challengeId: string, idToken: string, signal: AbortSignal) {
      return tokens(await request("auth/google/exchange", signal, { challengeId, idToken }));
    },
    async refresh(refreshToken: string, signal: AbortSignal) {
      return tokens(await request("auth/refresh", signal, { refreshToken }));
    },
    async me(accessToken: string, signal: AbortSignal) {
      return preferences(await request("me", signal, undefined, accessToken));
    },
    async timeZoneSettings(token: string, sessionSignal: AbortSignal, signal?: AbortSignal): Promise<TimeZoneSettings> {
      const { timeZone, revision, choices } = object(await request("settings/time-zone", signal, undefined, token, sessionSignal));
      if (typeof timeZone !== "string" || !isInstant(revision) || typeof revision !== "string" ||
          !Array.isArray(choices) || choices.length > 1_000 ||
          !choices.every((choice) => typeof choice === "string" && choice.length < 100)) throw new AccountApiError("INVALID_RESPONSE");
      return { timeZone, revision, choices };
    },
    async saveTimeZone(timeZone: string, revision: string, token: string, sessionSignal: AbortSignal) {
      const result = object(await request("settings/time-zone", undefined, { timeZone, revision }, token, sessionSignal, undefined, 200, "PATCH"));
      if (result.timeZone !== timeZone) throw new AccountApiError("INVALID_RESPONSE");
    },
    async exportCsv(month: string, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return await request("settings/export?month=" + encodeURIComponent(month), signal, undefined, token,
        sessionSignal, undefined, 200, "GET", "csv") as { chunks: Uint8Array[]; length: number } | null;
    },
    async modifyCsvDraft(action: "start" | "discard" | "clear_decisions", draftId: string, token: string,
      sessionSignal: AbortSignal, signal?: AbortSignal) {
      const response = object(await request("settings/import", signal, { action, draftId }, token, sessionSignal));
      if (response.accepted !== true) throw new AccountApiError("INVALID_RESPONSE");
    },
    async uploadCsvChunk(draftId: string, kind: "file" | "decisions", position: number, bytes: Uint8Array, token: string,
      sessionSignal: AbortSignal, signal?: AbortSignal) {
      const params = new URLSearchParams({ draft: draftId, kind, position: String(position) });
      const response = object(await request("settings/import?" + params, signal, bytes, token, sessionSignal, undefined, 200, "PUT"));
      if (response.accepted !== true) throw new AccountApiError("INVALID_RESPONSE");
    },
    async previewCsv(input: CsvPreviewInput, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const response = object(await request("settings/import", signal, { action: "preview", ...input }, token, sessionSignal));
      if (typeof response.previewAt !== "string" || typeof response.previewToken !== "string" ||
          !Array.isArray(response.rows) || response.rows.length > 10_000 || !Array.isArray(response.detectedColumns) ||
          !Array.isArray(response.categoryOptions) || !Array.isArray(response.categoriesToResolve)) throw new AccountApiError("INVALID_RESPONSE");
      return response as CsvPreview;
    },
    async reviewCsv(input: CsvReviewInput, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const response = object(await request("settings/import", signal, { action: "review", ...input }, token, sessionSignal));
      if (typeof response.reviewToken !== "string" || !Number.isSafeInteger(response.rowCount) ||
          !Array.isArray(response.categories) || !Array.isArray(response.subcategories)) throw new AccountApiError("INVALID_RESPONSE");
      return response as CsvFinalReview;
    },
    async confirmCsv(input: CsvConfirmInput, key: string, token: string, sessionSignal: AbortSignal) {
      return csvOutcome(await request("settings/import", undefined, { action: "confirm", ...input }, token, sessionSignal, key));
    },
    async reconcileCsv(key: string, token: string, sessionSignal: AbortSignal) {
      return csvOutcome(await request("settings/import", undefined, { action: "reconcile" }, token, sessionSignal, key));
    },
    async dashboard(accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return dashboard(await request("dashboard", signal, undefined, accessToken, sessionSignal));
    },
    async dashboardMonth(month: string, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return dashboardMonth(await request(withQuery("dashboard/month", { month }), signal, undefined, accessToken, sessionSignal));
    },
    async insights(query: InsightsQuery, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const { period, changeWindow, changeMonth, categoryId } = query;
      const path = withQuery("insights", { categoryId, period: period?.toString(), changeWindow: changeWindow?.toString(),
        changeMonth: changeWindow === 1 ? changeMonth : undefined });
      return insights(await request(path, signal, undefined, accessToken, sessionSignal));
    },
    async dashboardBalance(range: BalanceRange, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return dashboardBalance(await request(withQuery("dashboard/balance", range), signal, undefined, accessToken, sessionSignal));
    },
    async plannedMonth(query: MonthlyPlanQuery, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const row = object(await request(withQuery("planned", query), signal, undefined, token, sessionSignal));
      if (row.month !== query.month) throw new AccountApiError("INVALID_RESPONSE");
      return { ...planPage(row, monthlyPlan), pendingBills: string(row.pendingBills, positiveMoneyFormat),
        pendingIncome: string(row.pendingIncome, positiveMoneyFormat) };
    },
    async planTemplates(query: TemplateQuery, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const row = await request(withQuery("planned", { view: "templates", ...query }), signal, undefined, token, sessionSignal);
      return planPage(row, planTemplate);
    },
    async plannedItem(query: PlanDetailQuery, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const row = object(await request(withQuery("planned", query), signal, undefined, token, sessionSignal));
      const item = monthlyPlan(row.item);
      if (item.id !== query.id || item.type !== query.type || item.month !== query.month) throw new AccountApiError("INVALID_RESPONSE");
      return { currency: string(row.currency, currencyFormat), item };
    },
    async planCandidates(query: PlanCandidateQuery, token: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      const row = object(await request(withQuery("planned", { view: "candidates", ...query }), signal, undefined, token, sessionSignal));
      return { currency: string(row.currency, currencyFormat), items: array(row.items).map(planCandidate),
        nextCursor: row.nextCursor === null ? null : string(row.nextCursor, /^[\w-]{1,1400}\.[\w-]{43}$/) };
    },
    async adjustments(accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return adjustments(await request("balance-adjustments", signal, undefined, accessToken, sessionSignal));
    },
    async categories(type: TransactionType | undefined, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal, includeArchived = true): Promise<Category[]> {
      const path = withQuery("categories", { type, includeArchived: includeArchived ? "true" : undefined });
      return array(object(await request(path, signal, undefined, accessToken, sessionSignal)).items).map(category);
    },
    async transactions(filters: TransactionFilters, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return transactionPage(await request(withQuery("transactions", filters), signal, undefined, accessToken, sessionSignal));
    },
    async transactionDetail(id: string, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal) {
      return transactionDetail(await request(recordPath("transactions", id), signal, undefined, accessToken, sessionSignal));
    },
    async categoryDetail(id: string, accessToken: string, sessionSignal: AbortSignal, signal?: AbortSignal): Promise<CategoryDetail> {
      const value = object(await request(recordPath("categories", id), signal, undefined, accessToken, sessionSignal));
      return { ...category(value), revision: string(value.revision, revisionFormat) };
    },
    mutation,
    async createExpense(input: ExpenseInput, key: string, accessToken: string, sessionSignal: AbortSignal) {
      const value = object(await request("transactions", undefined, input, accessToken, sessionSignal, key, 201));
      if (!isStringMatching(value.id, /^[A-Za-z0-9_-]{1,256}$/)) throw new AccountApiError("INVALID_RESPONSE");
      return { id: value.id };
    },
    reconcileExpense: (key: string, accessToken: string, sessionSignal: AbortSignal) =>
      reconcile("transactions/reconcile", {}, key, accessToken, sessionSignal),
    reconcileMutation: (operation: FinanceMutationOperation, key: string, accessToken: string, sessionSignal: AbortSignal) =>
      reconcile("finance/reconcile", { operation }, key, accessToken, sessionSignal),
    async logout(refreshToken: string) {
      if (await request("auth/logout", undefined, { refreshToken }) !== null) {
        throw new AccountApiError("INVALID_RESPONSE");
      }
    },
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;
