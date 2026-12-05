import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 128-bit public identifier (22 base64url chars). Not a credential. */
export const newRoomId = () => randomBytes(16).toString("base64url");
/** 256-bit bearer secret (43 base64url chars). */
export const newSecret = () => randomBytes(32).toString("base64url");
export const newIdentity = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest();

/** Constant-time comparison of a presented secret against a stored hash. */
export function secretMatches(secret: string, storedHash: Buffer): boolean {
  const presented = hashSecret(secret);
  return presented.length === storedHash.length && timingSafeEqual(presented, storedHash);
}
