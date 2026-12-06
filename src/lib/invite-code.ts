import type { RoomMode } from "./validation";

/**
 * Short invite codes, shared as face.chiranjitkarmakar.com/kmtp-wqrs-bhdz.
 *
 * 12 lowercase letters with the look-alikes i, l and o left out (23 letters),
 * about 54 bits. Guessing is rate-limited, failed attempts lock out the caller,
 * and a code dies with its room (4 hours at most), so this is far out of reach.
 *
 * The first letter also tells the join page the mode before anyone joins, so a
 * broadcast viewer is never asked for the camera. It is only a hint: the server
 * decides the real role.
 */
export const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz";
export const CODE_LENGTH = 12;

/** Canonical form: 12 letters, no dashes. */
export const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export function modeFromCode(code: string): RoomMode {
  return CODE_ALPHABET.indexOf(code.charAt(0)) % 2 === 0 ? "meeting" : "broadcast";
}

/** Letters a code of this mode may start with. */
export function firstLetters(mode: RoomMode): string {
  return [...CODE_ALPHABET].filter((_, i) => (i % 2 === 0) === (mode === "meeting")).join("");
}

/** "kmtpwqrsbhdz" → "kmtp-wqrs-bhdz" */
export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

/** Accepts "kmtp-wqrs-bhdz", "KMTP WQRS BHDZ" or "kmtpwqrsbhdz"; returns the canonical code or null. */
export function normalizeCode(input: string): string | null {
  const code = input.toLowerCase().replace(/[\s-]/g, "");
  return CODE_RE.test(code) ? code : null;
}

export const shortInviteUrl = (origin: string, code: string) => `${origin}/${formatCode(code)}`;
