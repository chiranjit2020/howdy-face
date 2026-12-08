import { formatKeyParam, parseKeyParam, type CallKey } from "./e2ee-key";
import { CODE_RE, formatCode, normalizeCode } from "./invite-code";
import type { RoomMode } from "./validation";

/**
 * The host's link carries its secrets in the URL fragment (#...), which browsers never
 * send to the server, so they stay out of request logs and Referer headers.
 *   guest: /{code}#k={key}, e.g. /kmtp-wqrs-bhdz#k=… (see invite-code.ts); before short codes /r/{roomId}#i={inviteSecret}&m={mode}
 *   host : /r/{roomId}#h={hostSecret}&i={inviteSecret}&m={mode}&k={key}  (h is moved to sessionStorage on load)
 * k is the call's end-to-end encryption key (see e2ee-key.ts); calls made before it existed have none.
 * The mode hint only shapes the pre-join UI; the server decides the real role.
 */
export interface RoomFragment {
  invite?: string;
  host?: string;
  mode?: RoomMode;
  key?: CallKey;
}

const SECRET = /^[A-Za-z0-9_-]{43}$/;

export function parseFragment(hash: string): RoomFragment {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const out: RoomFragment = {};
  const i = params.get("i");
  const h = params.get("h");
  const m = params.get("m");
  if (i && (SECRET.test(i) || CODE_RE.test(i))) out.invite = i;
  if (h && SECRET.test(h)) out.host = h;
  if (m === "b") out.mode = "broadcast";
  else if (m === "m") out.mode = "meeting";
  const k = parseKeyParam(params.get("k"));
  if (k) out.key = k;
  return out;
}

export function inviteFragment(inviteSecret: string, mode: RoomMode, key?: CallKey): string {
  return `#i=${inviteSecret}&m=${mode === "broadcast" ? "b" : "m"}${key ? `&k=${formatKeyParam(key)}` : ""}`;
}

export function inviteUrl(origin: string, roomId: string, inviteSecret: string, mode: RoomMode, key?: CallKey): string {
  if (CODE_RE.test(inviteSecret)) return `${origin}/${formatCode(inviteSecret)}${key ? `#k=${formatKeyParam(key)}` : ""}`;
  return `${origin}/r/${roomId}${inviteFragment(inviteSecret, mode, key)}`;
}

/** Accepts a pasted invite link (short or long) or just the code, and returns the in-app path, or null. */
export function pathFromInviteLink(input: string, origin: string): string | null {
  const bare = normalizeCode(input.trim());
  if (bare) return `/${formatCode(bare)}`;
  try {
    const raw = input.trim();
    // "face.example.com/kmtp-wqrs-bhdz" pasted without https://
    const url = new URL(/^https?:\/\//i.test(raw) || raw.startsWith("/") ? raw : `https://${raw}`, origin);
    if (url.origin !== origin) return null;
    const code = normalizeCode(url.pathname.slice(1));
    // The encryption key rides along in the fragment; a typed code has none.
    const key = parseFragment(url.hash).key;
    if (code) return `/${formatCode(code)}${key ? `#k=${formatKeyParam(key)}` : ""}`;
    if (!/^\/r\/[A-Za-z0-9_-]{22}$/.test(url.pathname)) return null;
    if (!parseFragment(url.hash).invite) return null;
    return url.pathname + url.hash;
  } catch {
    return null;
  }
}
