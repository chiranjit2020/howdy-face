/**
 * End-to-end encryption keys. The call key is made in the host's browser and travels only in
 * the link's fragment (#k=…), which browsers never send to any server: not to HowdyFace, not to
 * LiveKit. Every app in the call encrypts its audio, video and in-call messages with it, so the
 * media server relays what it cannot read.
 *
 * In the link: `k=<key>` for the first key, `k=<key>.<n>` after the host reset the link n times
 * (the number tells the apps which slot of LiveKit's key ring the key belongs to).
 */

export const KEY_RING_SIZE = 16;
const KEY_RE = /^[A-Za-z0-9_-]{22}$/;

export interface CallKey {
  /** 128 random bits, base64url. */
  key: string;
  /** Slot in the key ring, 0–15. */
  index: number;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A fresh key from the browser's cryptographic random source. */
export function newCallKey(index = 0): CallKey {
  return { key: base64url(crypto.getRandomValues(new Uint8Array(16))), index: index % KEY_RING_SIZE };
}

/** The key that replaces `current` when the host resets the invite link. */
export const nextCallKey = (current: CallKey): CallKey => newCallKey(current.index + 1);

export function formatKeyParam(k: CallKey): string {
  return k.index === 0 ? k.key : `${k.key}.${k.index}`;
}

export function parseKeyParam(v: string | null | undefined): CallKey | null {
  if (!v) return null;
  const [key, idx, extra] = v.split(".");
  if (extra !== undefined || !key || !KEY_RE.test(key)) return null;
  if (idx === undefined) return { key, index: 0 };
  if (!/^\d{1,2}$/.test(idx) || Number(idx) >= KEY_RING_SIZE) return null;
  return { key, index: Number(idx) };
}

/**
 * Can this browser encrypt call frames the way LiveKit will try to? LiveKit picks the method from
 * the browser's *claimed* name: encoded streams for Chromium, script transforms for the rest. A
 * Firefox posing as Chrome (user-agent switchers) has only the other one, and LiveKit would then
 * send everything unencrypted. So the claimed name and the real ability must agree.
 */
export function canEncryptFrames(b: { claimsChromium: boolean; encodedStreams: boolean; scriptTransform: boolean }): boolean {
  return b.claimsChromium || !b.scriptTransform ? b.encodedStreams : true;
}
