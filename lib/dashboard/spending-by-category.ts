import { Prisma } from "@/generated/prisma/client";

export type DashboardSpendingCategory = {
  categoryId: string;
  categoryName: string;
  total: number;
  exactTotal?: string;
  subcategories: Array<{
    subcategoryId: string | null;
    subcategoryName: string;
    total: number;
    exactTotal?: string;
    exactShare?: string;
  }>;
};

export type SpendingBreakdownTransaction = {
  type: "INCOME" | "EXPENSE";
  amount: Prisma.Decimal;
  categoryId: string;
  subcategoryId: string | null;
  subcategoryUnavailable?: boolean;
  category: {
    name: string;
  };
  subcategory: {
    name: string;
  } | null;
};

type SubcategoryBucket = {
  subcategoryId: string | null;
  subcategoryName: string;
  total: Prisma.Decimal;
  unavailable: boolean;
};

type CategoryBucket = {
  categoryId: string;
  categoryName: string;
  total: Prisma.Decimal;
  subcategories: Map<string, SubcategoryBucket>;
};

const NO_SUBCATEGORY_KEY = "__no_subcategory__";
const NO_SUBCATEGORY_LABEL = "No subcategory";

function compareAmountsThenNames(
  left: { total: Prisma.Decimal; name: string },
  right: { total: Prisma.Decimal; name: string },
) {
  const amountComparison = right.total.comparedTo(left.total);

  return amountComparison === 0
    ? left.name.localeCompare(right.name)
    : amountComparison;
}

export function buildExactSpendingByCategory(
  transactions: SpendingBreakdownTransaction[],
) {
  const categories = new Map<string, CategoryBucket>();

  for (const transaction of transactions) {
    if (transaction.type !== "EXPENSE") {
      continue;
    }

    let category = categories.get(transaction.categoryId);

    if (!category) {
      category = {
        categoryId: transaction.categoryId,
        categoryName: transaction.category.name,
        total: new Prisma.Decimal(0),
        subcategories: new Map(),
      };
      categories.set(transaction.categoryId, category);
    }

    category.total = category.total.plus(transaction.amount);

    const subcategoryKey = transaction.subcategoryUnavailable ? ":unavailable" : transaction.subcategoryId ?? NO_SUBCATEGORY_KEY;
    let subcategory = category.subcategories.get(subcategoryKey);

    if (!subcategory) {
      subcategory = {
        subcategoryId: transaction.subcategoryId,
        subcategoryName: transaction.subcategoryUnavailable ? "Unavailable subcategory"
          : transaction.subcategory?.name ?? NO_SUBCATEGORY_LABEL,
        total: new Prisma.Decimal(0),
        unavailable: transaction.subcategoryUnavailable === true,
      };
      category.subcategories.set(subcategoryKey, subcategory);
    }

    subcategory.total = subcategory.total.plus(transaction.amount);
  }

  return Array.from(categories.values())
    .sort((left, right) =>
      compareAmountsThenNames(
        { total: left.total, name: left.categoryName },
        { total: right.total, name: right.categoryName },
      ),
    )
    .map((category) => ({
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      total: category.total,
      subcategories: Array.from(category.subcategories.values())
        .sort((left, right) =>
          compareAmountsThenNames(
            { total: left.total, name: left.subcategoryName },
            { total: right.total, name: right.subcategoryName },
          ),
        )
        .map((subcategory) => ({
          subcategoryId: subcategory.subcategoryId,
          subcategoryName: subcategory.subcategoryName,
          unavailable: subcategory.unavailable,
          total: subcategory.total,
        })),
    }));
}

export function toSpendingChartValues(
  categories: ReturnType<typeof buildExactSpendingByCategory>,
  includeExact = false,
): DashboardSpendingCategory[] {
  return categories.map((category) => ({
    ...category,
    total: category.total.toNumber(),
    ...(includeExact && { exactTotal: category.total.toFixed(2) }),
    subcategories: category.subcategories.map(({ subcategoryId, subcategoryName, total }) => ({
      subcategoryId, subcategoryName,
      total: total.toNumber(),
      ...(includeExact && {
        exactTotal: total.toFixed(2),
        exactShare: category.total.gt(0) ? total.div(category.total).mul(100).toFixed(1) : "0.0",
      }),
    })),
  }));
}

export function buildSpendingByCategory(transactions: SpendingBreakdownTransaction[]) {
  return toSpendingChartValues(buildExactSpendingByCategory(transactions));
}
