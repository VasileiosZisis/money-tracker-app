import { getLocalDateInTimeZone } from "@/lib/dates/time-zone";
import type { SearchParamsShape } from "@/lib/routes/search-params";
import {
  loadDashboardMonthData, loadDashboardTotalBalanceData, webDashboardReader,
  type DashboardData, type DashboardMonthData,
} from "@/lib/server/dashboard-reads";
import { requireWebFinanceAccount } from "@/lib/server/web-finance-store";
import { listBalanceAdjustments } from "./balance-adjustments";

export type {
  DashboardAttentionItem, DashboardAttentionItemTone, DashboardAttentionItemType,
  DashboardBalanceAdjustment, DashboardBalanceQueryParams, DashboardData, DashboardMonthData,
  DashboardPlannedBillStatus, DashboardPlannedIncomeStatus, DashboardTotalBalanceData,
  DashboardTotalBalanceEmptyReason,
} from "@/lib/server/dashboard-reads";

export async function getDashboardMonthData(
  month: string,
): Promise<DashboardMonthData> {
  const user = await requireWebFinanceAccount();

  const referenceDate = getLocalDateInTimeZone(user.timeZone);

  return loadDashboardMonthData(
    webDashboardReader,
    month,
    user.userId,
    referenceDate,
    user.currency,
    true,
  );
}

export async function getDashboardData(
  month: string,
  searchParams: SearchParamsShape,
): Promise<DashboardData> {
  const user = await requireWebFinanceAccount();

  const referenceDate = getLocalDateInTimeZone(user.timeZone);
  const [monthData, totalBalance, adjustments] = await Promise.all([
    loadDashboardMonthData(
      webDashboardReader,
      month,
      user.userId,
      referenceDate,
      user.currency,
      true,
    ),
    loadDashboardTotalBalanceData(webDashboardReader, {
      userId: user.userId,
      referenceDate,
      searchParams,
    }),
    listBalanceAdjustments(),
  ]);

  return { monthData, totalBalance: { ...totalBalance, adjustments } };
}
