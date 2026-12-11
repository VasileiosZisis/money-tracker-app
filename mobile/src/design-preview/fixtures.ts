export const today = "2026-12-10";
export const currentMonth = today.slice(0, 7);
export const completedMonths = [
  "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06",
  "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
] as const;
export type Kind = "Expense" | "Income";
export type Classification = { id: string; name: string; type: Kind; archived?: boolean; children: { id: string; name: string }[] };
export const classifications: Classification[] = [
  { id: "food", name: "Food & groceries", type: "Expense", children: [{ id: "groceries", name: "Groceries" }, { id: "dining", name: "Eating out" }] },
  { id: "home", name: "Home", type: "Expense", children: [{ id: "rent", name: "Rent" }, { id: "power", name: "Electricity" }] },
  { id: "transport", name: "Transport", type: "Expense", children: [{ id: "rail", name: "Rail" }] },
  { id: "travel", name: "Travel and accommodation", type: "Expense", archived: true, children: [{ id: "hotels", name: "Hotels" }] },
  { id: "salary", name: "Salary", type: "Income", children: [{ id: "primary", name: "Main job" }] },
  { id: "freelance", name: "Freelance", type: "Income", children: [] },
];
export type RecordItem = {
  id: string; type: Kind; category: string; subcategory?: string; amount: string; date: string; source?: string; note?: string;
};
export const records: RecordItem[] = [
  { id: "t1", type: "Expense", category: "food", subcategory: "groceries", amount: "430.00", date: "2026-12-10", source: "Market hall", note: "Pantry and groceries for guests." },
  { id: "t2", type: "Expense", category: "food", subcategory: "dining", amount: "90.00", date: "2026-12-10", source: "Corner café" },
  { id: "t3", type: "Expense", category: "transport", subcategory: "rail", amount: "285.00", date: "2026-12-08", source: "Rail pass" },
  { id: "t4", type: "Income", category: "freelance", amount: "650.00", date: "2026-12-06", source: "Fieldwork Studio" },
  { id: "t5", type: "Expense", category: "home", subcategory: "rent", amount: "1680.00", date: "2026-12-03", source: "Maple properties" },
  { id: "t6", type: "Expense", category: "travel", subcategory: "hotels", amount: "370.00", date: "2026-12-02", source: "Lakeside guesthouse" },
  { id: "t7", type: "Income", category: "salary", subcategory: "primary", amount: "3600.00", date: "2026-12-01", source: "Juniper Co." },
  { id: "t8", type: "Expense", category: "food", subcategory: "groceries", amount: "74.50", date: "2026-11-28", source: "Market hall" },
  { id: "t9", type: "Expense", category: "home", subcategory: "rent", amount: "1680.00", date: "2026-11-03", source: "Maple properties" },
  { id: "t10", type: "Expense", category: "food", subcategory: "groceries", amount: "535.50", date: "2026-11-24", source: "Co-op market" },
  { id: "t11", type: "Expense", category: "travel", subcategory: "hotels", amount: "370.00", date: "2026-11-12", source: "Birch guesthouse" },
  { id: "t12", type: "Expense", category: "transport", subcategory: "rail", amount: "1600.00", date: "2026-11-06", source: "Annual rail pass" },
  { id: "t13", type: "Income", category: "salary", subcategory: "primary", amount: "3150.00", date: "2026-11-01", source: "Juniper Co." },
  { id: "t14", type: "Expense", category: "travel", subcategory: "hotels", amount: "1300.00", date: "2026-06-19", source: "Lakeside guesthouse" },
];
export type Plan = {
  id: string; type: "Bill" | "Income"; name: string; category: string; subcategory?: string; day: string; amount: string;
  source?: string; note?: string; inactive?: boolean; historical?: boolean; eligibleMonth?: string;
};
export const templates: Plan[] = [
  { id: "p1", type: "Bill", name: "Home utilities", category: "home", subcategory: "power", day: "8", amount: "850.00", source: "Town utility" },
  { id: "p2", type: "Bill", name: "Rent", category: "home", subcategory: "rent", day: "3", amount: "1680.00", source: "Maple properties" },
  { id: "p3", type: "Bill", name: "Rail allowance", category: "transport", subcategory: "rail", day: "10", amount: "65.00" },
  { id: "p4", type: "Income", name: "Design retainer", category: "freelance", day: "6", amount: "500.00", source: "Fieldwork Studio" },
  { id: "p5", type: "Income", name: "December payroll", category: "salary", subcategory: "primary", day: "1", amount: "3600.00", source: "Juniper Co." },
  { id: "p6", type: "Bill", name: "Old rail pass", category: "transport", day: "12", amount: "35.00", inactive: true, eligibleMonth: "2026-11" },
  { id: "p7", type: "Income", name: "Workshop fee", category: "freelance", day: "20", amount: "225.00" },
  { id: "p8", type: "Bill", name: "Guesthouse deposit", category: "travel", subcategory: "hotels", day: "5", amount: "200.00", inactive: true, historical: true },
];
export type Occurrence = { origin: "Generated" | "Linked" | "Skipped"; recordId?: string };
export const occurrences: Record<string, Occurrence> = {
  "2026-12/p2": { origin: "Generated", recordId: "t5" },
  "2026-12/p4": { origin: "Linked", recordId: "t4" },
  "2026-12/p5": { origin: "Linked", recordId: "t7" },
  "2026-11/p8": { origin: "Skipped" },
};
export type Adjustment = { id: string; month: string; amount: string; note: string };
export const adjustments: Adjustment[] = [{ id: "a1", month: "2026-08", amount: "250.00", note: "Opening ledger correction" }];

export const months = [...completedMonths, currentMonth];
export const forecast = {
  projected: "$51.02", safe: "−$173.98", daily: "−$7.91", weekly: "−$55.36", remaining: "$1,568.98",
  pace: "$89.00", usual: "$31.14", paceChange: "185.8% above usual", received: "$4,250.00", planned: "$4,325.00",
  realization: "98.3%", realizationWidth: 98.3,
};
export const overRealized = { received: "$4,650.00", planned: "$4,325.00", realization: "107.5%", realizationWidth: 100 };

export const spendBars = [
  { id: "home", amount: "$1,680.00", share: "58.8%", width: 58.8, children: [{ id: "rent", amount: "$1,680.00", share: "100% of Home", width: 100 }] },
  { id: "food", amount: "$520.00", share: "18.2%", width: 18.2, children: [
    { id: "groceries", amount: "$430.00", share: "82.7% of Food & groceries", width: 82.7 },
    { id: "dining", amount: "$90.00", share: "17.3% of Food & groceries", width: 17.3 },
  ] },
  { id: "travel", amount: "$370.00", share: "13.0%", width: 13, children: [{ id: "hotels", amount: "$370.00", share: "100% of Travel and accommodation", width: 100 }] },
  { id: "transport", amount: "$285.00", share: "10.0%", width: 10, children: [{ id: "rail", amount: "$285.00", share: "100% of Transport", width: 100 }] },
];

export const cashFlow = [
  ["3400.00", "3500.00", "-100.00"], ["3200.00", "3350.00", "-150.00"], ["3200.00", "3200.00", "0.00"],
  ["3100.00", "3950.00", "-850.00"], ["3800.00", "3520.00", "280.00"], ["3500.00", "3720.00", "-220.00"],
  ["3600.00", "3870.00", "-270.00"], ["3500.00", "3860.00", "-360.00"], ["3550.00", "3970.00", "-420.00"],
  ["3300.00", "3300.00", "0.00"], ["3300.00", "3600.00", "-300.00"], ["3150.00", "4260.00", "-1110.00"],
  ["4250.00", "2855.00", "1395.00"],
] as const;
export const endingBalances = ["1560.00", "1410.00", "1410.00", "560.00", "840.00", "620.00",
  "350.00", "-10.00", "-180.00", "-180.00", "-480.00", "-1590.00"] as const;
export const openingBalance = "1660.00";

// Separate completed calendar-year ledger. Each year starts at the previous
// year's ending balance. The reference Monthly Snapshot stays independent.
export const fullYearLedger = {
  "2023": { opening: "0.00", monthly: ["100.00", "200.00", "300.00", "400.00", "500.00", "600.00",
    "700.00", "800.00", "900.00", "1000.00", "1100.00", "1200.00"] },
  "2024": { opening: "1200.00", monthly: ["1150.00", "1100.00", "1050.00", "1000.00", "950.00", "900.00",
    "850.00", "800.00", "750.00", "700.00", "650.00", "600.00"] },
  "2025": { opening: "600.00", monthly: ["450.00", "300.00", "150.00", "0.00", "-150.00", "-300.00",
    "-450.00", "-600.00", "-750.00", "-900.00", "-1050.00", "-1200.00"] },
} as const;
export const fullYearChanges = {
  "2023/2023": "1200.00", "2023/2024": "600.00", "2023/2025": "-1200.00",
  "2024/2024": "-600.00", "2024/2025": "-2400.00", "2025/2025": "-1800.00",
} as const;
// Reference net changes for each inclusive start/end pair. Index the row by
// the starting month and the value within that row by the number of months.
export const balanceChanges = [
  "-100.00 -250.00 -250.00 -1100.00 -820.00 -1040.00 -1310.00 -1670.00 -1840.00 -1840.00 -2140.00 -3250.00",
  "-150.00 -150.00 -1000.00 -720.00 -940.00 -1210.00 -1570.00 -1740.00 -1740.00 -2040.00 -3150.00",
  "0.00 -850.00 -570.00 -790.00 -1060.00 -1420.00 -1590.00 -1590.00 -1890.00 -3000.00",
  "-850.00 -570.00 -790.00 -1060.00 -1420.00 -1590.00 -1590.00 -1890.00 -3000.00",
  "280.00 60.00 -210.00 -570.00 -740.00 -740.00 -1040.00 -2150.00",
  "-220.00 -490.00 -850.00 -1020.00 -1020.00 -1320.00 -2430.00",
  "-270.00 -630.00 -800.00 -800.00 -1100.00 -2210.00",
  "-360.00 -530.00 -530.00 -830.00 -1940.00",
  "-170.00 -170.00 -470.00 -1580.00",
  "0.00 -300.00 -1410.00",
  "-300.00 -1410.00",
  "-1110.00",
].map((row) => row.split(" "));
export const trend = ["420.00", "450.00", "389.00", "462.00", "445.00", "506.00", "0.00",
  "520.00", "570.00", "479.00", "520.00", "610.00", "520.00"] as const;
export const statistics = {
  "3": { typical: "−$300.00", count: "0 positive · 2 negative · 1 break-even", income: ["$3,300.00", "$3,150.00 – $3,300.00", "$3,225.00 – $3,300.00"], expenses: ["$3,600.00", "$3,300.00 – $4,260.00", "$3,450.00 – $3,930.00"], coincidence: "1 below-typical income and above-typical spending · 1 neither", total: "$11,160.00", trends: "$520.00" },
  "6": { typical: "−$330.00", count: "0 positive · 5 negative · 1 break-even", income: ["$3,400.00", "$3,150.00 – $3,600.00", "$3,300.00 – $3,537.50"], expenses: ["$3,865.00", "$3,300.00 – $4,260.00", "$3,665.00 – $3,945.00"], coincidence: "1 below-typical income · 2 above-typical spending · 1 both · 1 neither", total: "$22,860.00", trends: "$520.00" },
  "12": { typical: "−$245.00", count: "1 positive · 9 negative · 2 break-even", income: ["$3,350.00", "$3,100.00 – $3,800.00", "$3,200.00 – $3,512.50"], expenses: ["$3,660.00", "$3,200.00 – $4,260.00", "$3,462.50 – $3,890.00"], coincidence: "2 below-typical income · 4 above-typical spending · 2 both · 1 neither", total: "$44,100.00", trends: "$470.50" },
} as const;
