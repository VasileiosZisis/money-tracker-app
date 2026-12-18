export type Choice = { id: string; label: string; detail?: string };

export function matchingPickerChoices(options: readonly Choice[], query: string, ordered?: boolean) {
  const search = query.trim().toLocaleLowerCase();
  const visible = options.filter(({ label, detail }) => label.toLocaleLowerCase().includes(search)
    || detail?.toLocaleLowerCase().includes(search));
  if (!ordered) visible.sort((a, b) => Number(Boolean(a.id)) - Number(Boolean(b.id)) || a.label.localeCompare(b.label));
  return visible;
}
