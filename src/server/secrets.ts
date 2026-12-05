import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 128-bit public identifier (22 base64url chars). Not a credential. */
export const newRoomId = () => randomBytes(16).toString("base64url");
/** 256-bit bearer secret (43 base64url chars). */
export const newSecret = () => randomBytes(32).toString("base64url");
export const newIdentity = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

/** SHA-256, hex. A slow KDF is not needed: the secrets are 256-bit random, not passwords. */
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Constant-time comparison of a presented secret against a stored hex hash. */
export function secretMatches(secret: string, storedHash: string): boolean {
  const presented = Buffer.from(hashSecret(secret), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}
