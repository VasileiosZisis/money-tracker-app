const inset = 10;

export function fitsFormViewport(fieldHeight: number, viewportHeight: number) {
  return fieldHeight <= viewportHeight - 2 * inset;
}

export function revealFieldOffset(scrollY: number, viewportHeight: number, fieldTop: number, fieldHeight: number) {
  if (viewportHeight <= 0 || fieldHeight <= 0) return scrollY;

  const fieldBottom = fieldTop + fieldHeight;
  // When the editor itself is taller than the viewport, prioritize its start.
  if (fieldTop < scrollY + inset || !fitsFormViewport(fieldHeight, viewportHeight)) {
    return Math.max(0, fieldTop - inset);
  }
  return Math.max(scrollY, fieldBottom - viewportHeight + inset);
}
