export function formatMoney(amount: string, currency: string, locale?: string) {
  const negative = amount.startsWith("-");
  const [whole, fraction] = (negative ? amount.slice(1) : amount).split(".");
  const money = new Intl.NumberFormat(locale, {
    style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  // Within this bound, a double is precise enough for Intl to round back to the exact cent.
  if (whole.length <= 13) return money.format(Number(amount));

  // Probe Intl with small numbers on engines without BigInt support in NumberFormat.
  const digits = new Intl.NumberFormat(locale, { useGrouping: false });
  const alphabet = Array.from({ length: 10 }, (_, digit) => digits.format(digit));
  const digitEnd = alphabet[1];
  const template = money.format(negative ? -123456789.11 : 123456789.11);
  const start = template.indexOf(digitEnd);
  const end = template.lastIndexOf(digitEnd) + digitEnd.length;
  const numeric = template.slice(start, end);
  const integer = numeric.slice(0, numeric.length - digitEnd.length * 2);
  const integerEnd = integer.lastIndexOf(alphabet[9]) + alphabet[9].length;
  const separator = integer.slice(integerEnd);
  const group = integer.slice(0, integerEnd).split(/[^\p{Number}]+/u);
  const primary = [...group.at(-1)!].length;
  const secondary = [...(group.at(-2) ?? group[0])].length;
  const groupingMark = integer.match(/[^\p{Number}]+/u)?.[0];
  const localize = (value: string) => [...value].map((digit) => alphabet[Number(digit)]).join("");
  const groups = [whole.slice(-primary)];
  let rest = whole.slice(0, -primary);
  while (rest && groupingMark) {
    groups.unshift(rest.slice(-secondary));
    rest = rest.slice(0, -secondary);
  }
  return template.slice(0, start) + localize(rest) + groups.map(localize).join(groupingMark ?? "") +
    separator + localize(fraction) + template.slice(end);
}

export function formatAccountDate(formatter: Intl.DateTimeFormat, date = new Date()) {
  const [month, day, year] = formatter.format(date).split("/");
  return `${year.padStart(4, "0")}-${month}-${day}`;
}

export function formatPeriod(value: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(value + "-01T00:00:00Z"));
}

export function formatLocalDate(value: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(new Date(value + "T00:00:00Z"));
}

export function adjacentMonth(value: string, direction: -1 | 1) {
  const [year, month] = value.split("-").map(Number);
  const ordinal = year * 12 + month - 1 + direction;
  if (ordinal < 12 || ordinal >= 120_000) return value;
  return `${String(Math.floor(ordinal / 12)).padStart(4, "0")}-${String(ordinal % 12 + 1).padStart(2, "0")}`;
}
