import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { getMonthRange } from "@/lib/dates/month";
import { db } from "@/lib/db";

export type TransactionFilters = {
  month: string;
  type?: "INCOME" | "EXPENSE";
  categoryId?: string;
  subcategoryId?: string;
  withoutSubcategory?: true;
};

export type TransactionPosition = { localDate: string; createdAt: Date; id: string };

export function transactionMonthDates(month: string) {
  const { start, endExclusive } = getMonthRange(month);
  return month === "9999-12" ? { gte: start, lte: "9999-12-31" } : { gte: start, lt: endExclusive };
}

export async function readMonthlyActuals(userId: string, month: string) {
  const totals = await db.transaction.groupBy({
    by: ["type"],
    where: { userId, localDate: transactionMonthDates(month) },
    _sum: { amount: true },
  });
  const income = totals.find((row) => row.type === "INCOME")?._sum.amount ?? new Prisma.Decimal(0);
  const expense = totals.find((row) => row.type === "EXPENSE")?._sum.amount ?? new Prisma.Decimal(0);
  return { income, expense, net: income.minus(expense) };
}

const categoryRef = { id: true, name: true, type: true, isArchived: true } as const;
const subcategoryRef = { id: true, name: true } as const;

export function readCategoryReferences(userId: string, options: { type?: TransactionFilters["type"]; includeArchived: boolean }) {
  return db.category.findMany({
    where: { userId, type: options.type, isArchived: options.includeArchived ? undefined : false },
    select: {
      ...categoryRef,
      subcategories: { select: subcategoryRef, orderBy: [{ name: "asc" }, { id: "asc" }] },
    },
    orderBy: [{ type: "asc" }, { name: "asc" }, { id: "asc" }],
  });
}

export async function readTransactionFilterErrors(userId: string, filters: TransactionFilters) {
  const { type, categoryId, subcategoryId } = filters;
  const [category, subcategory] = await Promise.all([
    categoryId === undefined ? null : db.category.findFirst({
      where: { id: categoryId, userId, type },
      select: { id: true },
    }),
    subcategoryId === undefined ? null : db.subcategory.findFirst({
      where: { id: subcategoryId, category: { userId, id: categoryId, type } },
      select: { id: true },
    }),
  ]);
  const errors: Record<string, string[]> = {};
  if (categoryId !== undefined && category === null) errors.categoryId = ["Choose a category valid for this filter."];
  if (subcategoryId !== undefined && subcategory === null) errors.subcategoryId = ["Choose a subcategory valid for this filter."];
  return errors;
}

export function readTransactions(
  userId: string,
  { month, type, categoryId, subcategoryId, withoutSubcategory }: TransactionFilters,
  page?: { take: number; after: TransactionPosition | null },
) {
  const after = page?.after;
  return db.transaction.findMany({
    where: {
      userId,
      localDate: transactionMonthDates(month),
      type,
      categoryId,
      subcategoryId: withoutSubcategory ? null : subcategoryId,
      // The public DTO includes related names. Fence those relations even for legacy rows.
      ...(page && {
        category: { userId },
        AND: [
          { OR: [{ subcategoryId: null }, { subcategory: { category: { userId } } }] },
          ...(after ? [{ OR: [
            { localDate: { lt: after.localDate } },
            { localDate: after.localDate, createdAt: { lt: after.createdAt } },
            { localDate: after.localDate, createdAt: after.createdAt, id: { lt: after.id } },
          ] }] : []),
        ],
      }),
    },
    select: {
      id: true, type: true, amount: true, localDate: true, createdAt: true, updatedAt: true,
      categoryId: true, subcategoryId: true, source: true, note: true,
      category: { select: categoryRef },
      subcategory: { select: subcategoryRef },
    },
    orderBy: [{ localDate: "desc" }, { createdAt: "desc" }, ...(page ? [{ id: "desc" } as const] : [])],
    take: page?.take,
  });
}
