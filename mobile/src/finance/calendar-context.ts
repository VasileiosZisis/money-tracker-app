export function accountCalendar(localDate?: string, locale?: string) {
  if (!localDate || !/^\d{4}-\d{2}-\d{2}$/.test(localDate)) return undefined;
  const [year, month, day] = localDate.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLength = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!year || !monthLength || day < 1 || day > monthLength) return undefined;
  const monthName = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(localDate + "T12:00:00Z"));
  const daysLeft = monthLength - day;
  return { monthName, daysLeft, daysLabel: `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left` };
}
