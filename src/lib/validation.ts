import { z } from "zod";
import { CODE_RE } from "./invite-code";

// base64url, length matches the generators in server/secrets.ts
export const roomIdSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
export const secretSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** Short invite code (see invite-code.ts). */
export const inviteCodeSchema = z.string().regex(CODE_RE);
export const identitySchema = z.string().regex(/^[a-z]{1,8}_[A-Za-z0-9_-]{11,22}$/);

export const roomModeSchema = z.enum(["meeting", "broadcast"]);
export type RoomMode = z.infer<typeof roomModeSchema>;
export type Role = "host" | "participant" | "viewer";

/** Trims, strips control and bidi-override characters, collapses whitespace. */
export function sanitizeDisplayName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const displayNameSchema = z
  .string()
  .transform(sanitizeDisplayName)
  .pipe(z.string().min(1, "Enter a name").max(40, "Name is too long"));

export const createRoomBody = z.object({ mode: roomModeSchema }).strict();
// The invite is a short code (current) or a 43-char secret (links made before short codes).
export const joinRoomBody = z.object({ secret: z.union([inviteCodeSchema, secretSchema]), displayName: displayNameSchema }).strict();
export const joinByCodeBody = z.object({ code: inviteCodeSchema, displayName: displayNameSchema }).strict();
export const hostActionBody = z.object({ hostSecret: secretSchema }).strict();
export const requestIdSchema = roomIdSchema;
export const requestPollBody = z.object({ requestSecret: secretSchema }).strict();
export const decideRequestBody = z.object({ hostSecret: secretSchema, admit: z.boolean() }).strict();
export const roomSettingsBody = z.object({ hostSecret: secretSchema, askToJoin: z.boolean() }).strict();
export const emptyBody = z.object({}).strict();
