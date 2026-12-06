/** A tile's place on the stage, as fractions of its width and height (0–1). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Bento layout for three or more people. The first rect is the featured tile (whoever is
 * speaking): on top when the phone is upright, on the left when it lies sideways. Everyone
 * else shares the rest in rows; a row with fewer people gets wider tiles, so there are
 * never gaps, and the wider rows come last.
 */
export function bento(count: number, portrait: boolean): Rect[] {
  if (count <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  const others = count - 1;
  // The featured tile gets more room while the others are few.
  const f = others <= 3 ? 0.62 : 0.5;
  const cols = portrait ? (others <= 2 ? others : others <= 4 ? 2 : 3) : others <= 2 ? 1 : others <= 6 ? 2 : 3;
  const rows = Math.ceil(others / cols);
  const base = Math.floor(others / rows);
  const fuller = others % rows; // this many rows hold one more tile; they go first

  const featured: Rect = portrait ? { x: 0, y: 0, w: 1, h: f } : { x: 0, y: 0, w: f, h: 1 };
  const zone: Rect = portrait ? { x: 0, y: f, w: 1, h: 1 - f } : { x: f, y: 0, w: 1 - f, h: 1 };
  const out = [featured];
  for (let r = 0; r < rows; r++) {
    const inRow = base + (r < fuller ? 1 : 0);
    for (let i = 0; i < inRow; i++) {
      out.push({ x: zone.x + (zone.w * i) / inRow, y: zone.y + (zone.h * r) / rows, w: zone.w / inRow, h: zone.h / rows });
    }
  }
  return out;
}
