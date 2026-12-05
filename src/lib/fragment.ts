import type { RoomMode } from "./validation";

/**
 * Room links carry secrets in the URL fragment (#...), which browsers never
 * send to the server, so they stay out of request logs and Referer headers.
 *   guest: /r/{roomId}#i={inviteSecret}&m={mode}
 *   host : /r/{roomId}#h={hostSecret}&i={inviteSecret}&m={mode}  (h is moved to sessionStorage on load)
 * The mode hint only shapes the pre-join UI; the server decides the real role.
 */
export interface RoomFragment {
  invite?: string;
  host?: string;
  mode?: RoomMode;
}

const SECRET = /^[A-Za-z0-9_-]{43}$/;

export function parseFragment(hash: string): RoomFragment {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const out: RoomFragment = {};
  const i = params.get("i");
  const h = params.get("h");
  const m = params.get("m");
  if (i && SECRET.test(i)) out.invite = i;
  if (h && SECRET.test(h)) out.host = h;
  if (m === "b") out.mode = "broadcast";
  else if (m === "m") out.mode = "meeting";
  return out;
}

export function inviteFragment(inviteSecret: string, mode: RoomMode): string {
  return `#i=${inviteSecret}&m=${mode === "broadcast" ? "b" : "m"}`;
}

export function inviteUrl(origin: string, roomId: string, inviteSecret: string, mode: RoomMode): string {
  return `${origin}/r/${roomId}${inviteFragment(inviteSecret, mode)}`;
}

/** Accepts a pasted full invite link and returns the in-app path, or null. */
export function pathFromInviteLink(input: string, origin: string): string | null {
  try {
    const url = new URL(input.trim(), origin);
    if (url.origin !== origin) return null;
    if (!/^\/r\/[A-Za-z0-9_-]{22}$/.test(url.pathname)) return null;
    if (!parseFragment(url.hash).invite) return null;
    return url.pathname + url.hash;
  } catch {
    return null;
  }
}
