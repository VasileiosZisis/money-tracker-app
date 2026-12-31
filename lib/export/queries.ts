import "server-only";

export const csvRowsForMonth = `
  SELECT t."localDate", t."type", t."amount"::text, t."source", t."note", t."createdAt",
    c."name" AS "categoryName", s."name" AS "subcategoryName"
  FROM "Transaction" t
  JOIN "Category" c ON c."id" = t."categoryId" AND c."userId" = t."userId"
  LEFT JOIN "Tag" s ON s."id" = t."tagId" AND s."categoryId" = c."id"
  WHERE t."userId" = $1 AND t."localDate" >= $2 AND t."localDate" < $3
  ORDER BY t."localDate", t."createdAt"
`;
