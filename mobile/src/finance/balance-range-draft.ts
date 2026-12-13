export function validateCustomBalanceRange(start: string, end: string, latest: string, mode: "Months" | "Years") {
  const years = mode === "Years";
  const shape = years ? /^(?!0000)\d{4}$/ : /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;
  const format = years ? "YYYY" : "YYYY-MM";
  const startError = !shape.test(start) ? `Enter a start ${years ? "year" : "month"} as ${format}.` : undefined;
  let endError = !shape.test(end) ? `Enter an end ${years ? "year" : "month"} as ${format}.` : undefined;
  if (!endError && end > latest) endError = years ? "Choose an end year that has finished." : "Choose an end month that has finished.";
  else if (!endError && !startError && start > end) endError = "The start must be before or equal to the end.";
  return { start: startError, end: endError };
}
