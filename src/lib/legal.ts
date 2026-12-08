/**
 * Facts the legal pages repeat, kept in one place (the same operator and contact as Howdy, per
 * decision D12: HowdyFace reuses Howdy's legal structure). Bump `version` and `updated` whenever
 * the words of a page change.
 */
export const LEGAL = {
  operator: "Chiranjit Karmakar",
  country: "India",
  site: "face.chiranjitkarmakar.com",
  /** Must receive mail before launch (Howdy's ADR-019 to-do). */
  contactEmail: "privacy@howdy.chiranjitkarmakar.com",
  minimumAge: 18,
  version: "1.0",
  /** ISO date the current words took effect. */
  effective: "2026-12-08",
} as const;

export const LEGAL_PAGES = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/contact", label: "Contact" },
] as const;

export function formatLegalDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
