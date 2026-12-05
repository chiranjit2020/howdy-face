/** Up to two initials from a display name. */
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

// Howdy's soft pastels, so someone with their camera off still has a warm tile.
const TONES = ["bg-peach", "bg-mint", "bg-lavender", "bg-butter", "bg-powder"] as const;

/** A stable pastel per person (same name or identity, same colour). */
export function toneFor(key: string) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}
