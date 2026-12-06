import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { CODE_ALPHABET, CODE_LENGTH, firstLetters } from "@/lib/invite-code";
import type { RoomMode } from "@/lib/validation";

/** 128-bit public identifier (22 base64url chars). Not a credential. */
export const newRoomId = () => randomBytes(16).toString("base64url");
/** 256-bit bearer secret (43 base64url chars). */
export const newSecret = () => randomBytes(32).toString("base64url");
/** Short invite code (about 54 bits); its first letter carries the mode. */
export function newInviteCode(mode: RoomMode): string {
  const first = firstLetters(mode);
  let code = first.charAt(randomInt(first.length));
  for (let i = 1; i < CODE_LENGTH; i++) code += CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length));
  return code;
}
export const newIdentity = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

/**
 * SHA-256, hex. A slow KDF is not needed: secrets are random, not chosen by people, and
 * guessing goes through the rate-limited join route, not offline against the hashes.
 */
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Constant-time comparison of a presented secret against a stored hex hash. */
export function secretMatches(secret: string, storedHash: string): boolean {
  const presented = Buffer.from(hashSecret(secret), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}
