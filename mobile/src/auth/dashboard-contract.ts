export const balanceRanges = [
  ["all-time", "All time"], ["current-year", "Current year"],
  ["last-3-months", "Last 3 completed months"], ["last-6-months", "Last 6 completed months"],
  ["last-9-months", "Last 9 completed months"], ["last-12-months", "Last 12 completed months"],
  ["previous-1-year", "Previous full year"], ["previous-2-years", "Previous 2 full years"],
  ["previous-3-years", "Previous 3 full years"], ["custom", "Custom range"],
] as const;

export type BalanceRange = {
  balanceRange: typeof balanceRanges[number][0];
  balanceMode?: "months" | "years";
  balanceStart?: string;
  balanceEnd?: string;
};
export type AdjustmentInput = { amount: string; effectiveMonth: string; note: string };
export type Adjustment = Omit<AdjustmentInput, "note"> & { id: string; revision: string; note: string | null };
