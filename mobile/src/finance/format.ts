const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const moneyTemplates = new Map<string, (whole: string, fraction: string) => string>();

function dateFormatter(locale: string | undefined, period: boolean) {
  const key = `${locale ?? ""}/${period}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, period ? { month: "long", year: "numeric", timeZone: "UTC" }
      : { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

function moneyTemplate(currency: string, locale: string | undefined, precision: number, negative: boolean, wholeLength: number) {
  const probeLength = Math.min(wholeLength, 13);
  const key = `${currency}/${locale ?? ""}/${precision}/${negative}/${probeLength}`;
  const cached = moneyTemplates.get(key);
  if (cached) return cached;
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency", currency, minimumFractionDigits: precision, maximumFractionDigits: precision,
  });
  const digits = new Intl.NumberFormat(locale, { useGrouping: false });
  const alphabet = Array.from({ length: 10 }, (_, digit) => digits.format(digit));
  const localize = (value: string) => value.replace(/\d/g, (digit) => alphabet[Number(digit)]);
  // Intl only receives a safe integer probe for placement, signs and grouping.
  // The actual amount never becomes a floating-point number.
  const probe = Number("1".repeat(probeLength)) * (negative ? -1 : 1);
  const parts = formatter.formatToParts(probe);
  const groups = parts.filter((part) => part.type === "integer").map(({ value }) => [...value].length);
  const groupingMark = parts.find((part) => part.type === "group")?.value;
  const primary = groups.at(-1) ?? probeLength;
  const secondary = groups.at(-2) ?? primary;
  const render = (whole: string, fraction: string) => {
    const localizedGroups = [whole.slice(-primary)];
    let rest = whole.slice(0, -primary);
    while (rest && groupingMark) {
      localizedGroups.unshift(rest.slice(-secondary));
      rest = rest.slice(0, -secondary);
    }
    const integer = localize(rest) + localizedGroups.map(localize).join(groupingMark ?? "");
    let includedInteger = false;
    return parts.map((part) => {
      if (part.type === "integer") {
        if (includedInteger) return "";
        includedInteger = true;
        return integer;
      }
      if (part.type === "group") return "";
      if (part.type === "fraction") return localize(fraction);
      return part.value;
    }).join("");
  };
  if (moneyTemplates.size >= 120) moneyTemplates.clear();
  moneyTemplates.set(key, render);
  return render;
}

export function formatMoney(amount: string, currency: string, locale?: string, precision = 2) {
  const negative = amount.startsWith("-");
  const [whole, fraction = ""] = (negative ? amount.slice(1) : amount).split(".");
  return moneyTemplate(currency, locale, precision, negative, whole.length)(whole, fraction.padEnd(precision, "0"));
}

export function formatAccountDate(formatter: Intl.DateTimeFormat, date = new Date()) {
  const [month, day, year] = formatter.format(date).split("/");
  return `${year.padStart(4, "0")}-${month}-${day}`;
}

export function formatPeriod(value: string, locale?: string) {
  return dateFormatter(locale, true).format(new Date(value + "-01T00:00:00Z"));
}

export function formatLocalDate(value: string, locale?: string) {
  return dateFormatter(locale, false).format(new Date(value + "T00:00:00Z"));
}

export function adjacentMonth(value: string, direction: number) {
  const [year, month] = value.split("-").map(Number);
  const ordinal = year * 12 + month - 1 + direction;
  if (ordinal < 12 || ordinal >= 120_000) return value;
  return `${String(Math.floor(ordinal / 12)).padStart(4, "0")}-${String(ordinal % 12 + 1).padStart(2, "0")}`;
}
