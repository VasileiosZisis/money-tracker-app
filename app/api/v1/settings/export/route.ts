import { apiError, apiNoContent, readHead, readOptions } from "@/lib/api/v1/http";
import { boundedFinancialGet } from "@/lib/api/v1/financial-reads";
import { getMonthRange } from "@/lib/dates/month";
import { csvHeader, serializeCsvRow, type ExportCsvRow } from "@/lib/export/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = boundedFinancialGet(["month"], async (requestId, tx, account, query) => {
  const month = query.get("month");
  if (!month || !/^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return apiError(requestId, "INVALID_REQUEST");
  }
  const { start, endExclusive } = getMonthRange(month);
  const end = month === "9999-12" ? "9999-12-32" : endExclusive;
  const { rows } = await tx.query<ExportCsvRow & { oversized: boolean }>("selectCsvExportRows", [account.userId, start, end]);
  if (rows[0]?.oversized) return apiError(requestId, "EXPORT_TOO_LARGE");
  if (!rows.length) return apiNoContent(requestId);

  let index = 0;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(encoder.encode(csvHeader)); },
    pull(controller) {
      const end = Math.min(index + 128, rows.length);
      let chunk = "";
      for (; index < end; index++) chunk += "\n" + serializeCsvRow(rows[index]);
      controller.enqueue(encoder.encode(chunk));
      if (index >= rows.length) controller.close();
    },
  });
  return new Response(stream, { headers: {
    "Cache-Control": "private, no-store", "X-Request-Id": requestId,
    "Content-Type": "text/csv; charset=utf-8", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `attachment; filename="transactions-${month}.csv"`,
  } });
});

export { readHead as HEAD, readOptions as OPTIONS };
