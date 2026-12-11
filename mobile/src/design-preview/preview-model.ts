import { adjustments, classifications, occurrences, records, templates, type Classification, type Occurrence, type Plan, type RecordItem } from "./fixtures";
import { formatAccountDate } from "../finance/format";

const fictionalInstant = new Date("2026-12-10T23:30:00Z");
export function previewLocalDate(timeZone: string) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit", timeZone } as const;
  return formatAccountDate(new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", options), fictionalInstant);
}

export function fixturePlanStatus(month: string, day: string, accountToday: string) {
  const date = month + "-" + day.padStart(2, "0");
  if (date === accountToday) return "Due today";
  if (date > accountToday) return "Upcoming";
  return month === accountToday.slice(0, 7) ? "Overdue" : "Passed";
}
export type Scene = "Reference" | "Empty" | "Over 100%" | "Loading" | "Read error" | "Limited history" | "Long amounts";
export type Filters = { type: "All" | "Expense" | "Income"; category: string; subcategory: string };
export const cleanFilters: Filters = { type: "All", category: "", subcategory: "" };
export function changeFilters<K extends keyof Filters>(filters: Filters, key: K, value: Filters[K]): Filters {
  if (key === "type") return { ...cleanFilters, type: value as Filters["type"] };
  if (key === "category") return { ...filters, category: value, subcategory: "" };
  return { ...filters, [key]: value };
}
export function historyRows(records: RecordItem[], month: string, filters: Filters) {
  return records.filter((row) => row.date.startsWith(month) && (filters.type === "All" || filters.type === row.type)
    && (!filters.category || row.category === filters.category) && (!filters.subcategory || row.subcategory === filters.subcategory))
    .sort((a, b) => b.date.localeCompare(a.date));
}
export function fixtureSaveNotice(row: RecordItem, history?: { month: string; filters: Filters }) {
  if (!history || historyRows([row], history.month, history.filters).length) return "Fictional transaction saved.";
  return row.date.startsWith(history.month) ? "Fictional transaction saved outside the current filters."
    : "Fictional transaction saved in a different month.";
}
export function makePreview() {
  return { records, classifications, templates, occurrences, adjustments, zone: "America/New_York", revised: false,
    pending: undefined as RecordItem | undefined };
}
export type FixtureState = ReturnType<typeof makePreview>;
export function holdFixtureTransaction(state: FixtureState, draft: RecordItem): FixtureState {
  return state.pending ? state : { ...state, pending: draft };
}
export function completeFixtureTransaction(state: FixtureState, draft: RecordItem, recordId: string, retry: boolean): FixtureState {
  if (state.pending) {
    const pending = state.pending;
    if (!retry || pending.id !== draft.id || pending.date !== draft.date || pending.amount !== draft.amount ||
      pending.type !== draft.type || pending.category !== draft.category || pending.subcategory !== draft.subcategory ||
      pending.source !== draft.source || pending.note !== draft.note) return state;
  } else if (retry) return state;
  return { ...state, pending: undefined, revised: true,
    records: [{ ...draft, id: recordId }, ...state.records.filter(({ id }) => id !== recordId)] };
}
export function blocksPendingClassification(state: FixtureState, entry: Classification) {
  const pending = state.pending;
  return !!(pending?.category === entry.id && pending.subcategory && !entry.children.some(({ id }) => id === pending.subcategory));
}
export function saveClassification(state: FixtureState, entry: Classification): FixtureState {
  if (blocksPendingClassification(state, entry)) return state;
  const validChildren = new Set(entry.children.map(({ id }) => id));
  function clearRemoved<T extends RecordItem | Plan>(row: T): T {
    return row.category === entry.id && row.subcategory && !validChildren.has(row.subcategory) ? { ...row, subcategory: undefined } : row;
  }
  return {
    ...state, revised: true, classifications: [...state.classifications.filter(({ id }) => id !== entry.id), entry],
    records: state.records.map(clearRemoved), templates: state.templates.map(clearRemoved),
  };
}
export function handlePlan(state: FixtureState, key: string, origin: Occurrence["origin"], transaction?: RecordItem) {
  const recordId = transaction?.id;
  if (state.occurrences[key] || (recordId && Object.values(state.occurrences).some((item) => item.recordId === recordId))) return state;
  if (origin === "Generated" && (!recordId || state.records.some((row) => row.id === recordId))) return state;
  if (origin === "Linked" && (!recordId || !state.records.some((row) => row.id === recordId))) return state;
  return {
    ...state, revised: true, records: origin === "Generated" && transaction ? [...state.records, transaction] : state.records,
    occurrences: { ...state.occurrences, [key]: { origin, recordId } },
  };
}
export function removeTransaction(state: FixtureState, id: string): FixtureState {
  if (state.pending?.id === id) return state;
  return { ...state, revised: true, records: state.records.filter((row) => row.id !== id),
    occurrences: Object.fromEntries(Object.entries(state.occurrences).filter(([, value]) => value.recordId !== id)) };
}
export function undoPlan(state: FixtureState, key: string): FixtureState {
  const occurrence = state.occurrences[key];
  if (occurrence?.origin === "Generated" && occurrence.recordId && state.pending?.id === occurrence.recordId) return state;
  const next = occurrence?.origin === "Generated" && occurrence.recordId ? removeTransaction(state, occurrence.recordId) : state;
  return { ...next, revised: true, occurrences: Object.fromEntries(Object.entries(next.occurrences).filter(([id]) => id !== key)) };
}
export function positiveAmount(raw: string) {
  const text = raw.trim().replace(",", ".");
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(text) || !/[1-9]/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return whole + "." + fraction.padEnd(2, "0");
}

// Keep the fictional editor consistent with the server normalization. The native
// package is built in isolation, so it cannot import the web implementation.
export function normalizeFixtureClassification(value: string) {
  let handled = false;
  return value.trim().split(/(\s+)/).map((token) => {
    const isCased = (character: string) => character.toUpperCase() !== character.toLowerCase();
    const cased = [...token].some(isCased);
    if (!cased) return token;
    const first = !handled;
    handled = true;
    if (token === token.toUpperCase()) return token;
    const lower = token.toLowerCase();
    if (!first) return lower;
    const characters = [...lower];
    const index = characters.findIndex(isCased);
    if (index >= 0) characters[index] = characters[index].toUpperCase();
    return characters.join("");
  }).join("");
}
