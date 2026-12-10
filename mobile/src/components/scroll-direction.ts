export type ScrollDirection = { offset: number; distance: number; hidden: boolean };
export const visibleHeader: ScrollDirection = { offset: 0, distance: 0, hidden: false };

export function trackHeader(state: ScrollDirection, offset: number, maximum: number): ScrollDirection {
  if (offset <= 8 || maximum < 32) return visibleHeader;
  const position = Math.min(offset, maximum);
  const delta = position - state.offset;
  if (Math.abs(delta) < 1) return state;
  const distance = Math.sign(delta) === Math.sign(state.distance) ? state.distance + delta : delta;
  return { offset: position, distance, hidden: distance >= 20 ? true : distance <= -12 ? false : state.hidden };
}
