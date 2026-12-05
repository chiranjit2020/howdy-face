/**
 * Chooses grid columns/rows so tiles stay as large as possible.
 * Portrait screens stack vertically first (phones held upright).
 */
export function gridShape(count: number, portrait: boolean): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  let cols: number;
  if (portrait) cols = count <= 3 ? 1 : count <= 8 ? 2 : 3;
  else cols = count <= 2 ? 2 : count <= 4 ? 2 : count <= 9 ? 3 : 4;
  return { cols, rows: Math.ceil(count / cols) };
}
