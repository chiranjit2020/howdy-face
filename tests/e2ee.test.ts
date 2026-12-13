import { describe, expect, it } from "vitest";
import { canEncryptFrames, formatKeyParam, KEY_RING_SIZE, newCallKey, nextCallKey, parseKeyParam } from "@/lib/e2ee-key";
import { inviteUrl, parseFragment, pathFromInviteLink } from "@/lib/fragment";

const origin = "https://face.test";

describe("end-to-end call keys", () => {
  it("are 128 random bits, base64url, different every time", () => {
    const a = newCallKey();
    const b = newCallKey();
    expect(a.key).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.index).toBe(0);
  });

  it("round-trip through the link, with the ring slot after a reset", () => {
    const k = newCallKey();
    expect(parseKeyParam(formatKeyParam(k))).toEqual(k);
    const next = nextCallKey(k);
    expect(next.index).toBe(1);
    expect(next.key).not.toBe(k.key);
    expect(formatKeyParam(next)).toBe(`${next.key}.1`);
    expect(parseKeyParam(formatKeyParam(next))).toEqual(next);
  });

  it("are only used where the browser can really encrypt the way LiveKit will try to", () => {
    const can = (claimsChromium: boolean, encodedStreams: boolean, scriptTransform: boolean) =>
      canEncryptFrames({ claimsChromium, encodedStreams, scriptTransform });
    expect(can(true, true, true)).toBe(true); // Chrome, Edge
    expect(can(true, true, false)).toBe(true); // older Chrome
    expect(can(false, false, true)).toBe(true); // Firefox, Safari
    expect(can(true, false, true)).toBe(false); // Firefox posing as Chrome: LiveKit would send in the clear
    expect(can(false, false, false)).toBe(false); // neither way exists
  });

  it("wrap around the 16-slot key ring", () => {
    expect(nextCallKey({ key: newCallKey().key, index: KEY_RING_SIZE - 1 }).index).toBe(0);
  });

  it("reject anything malformed", () => {
    const key = newCallKey().key;
    for (const bad of ["", "short", `${key}x`, `${key}.16`, `${key}.-1`, `${key}.1.2`, `${key}.`, `${key}.a`, `${key.slice(1)}!`]) {
      expect(parseKeyParam(bad)).toBeNull();
    }
  });

  it("travel only in the fragment of invite links, never the path or query", () => {
    const k = newCallKey();
    const url = new URL(inviteUrl(origin, "r".repeat(22), "kmtpwqrsbhdz", "meeting", k));
    expect(url.pathname).toBe("/kmtp-wqrs-bhdz");
    expect(url.search).toBe("");
    expect(url.hash).toBe(`#k=${k.key}`);
    expect(parseFragment(url.hash).key).toEqual(k);
  });

  it("survive pasting the link on the home page; a typed code has no key", () => {
    const k = { key: newCallKey().key, index: 3 };
    expect(pathFromInviteLink(`${origin}/kmtp-wqrs-bhdz#k=${formatKeyParam(k)}`, origin)).toBe(`/kmtp-wqrs-bhdz#k=${k.key}.3`);
    expect(pathFromInviteLink("kmtp-wqrs-bhdz", origin)).toBe("/kmtp-wqrs-bhdz");
    // A broken key is dropped rather than passed on.
    expect(pathFromInviteLink(`${origin}/kmtp-wqrs-bhdz#k=nope`, origin)).toBe("/kmtp-wqrs-bhdz");
  });

  it("are kept in the host's long link next to the invite", () => {
    const k = newCallKey();
    const secret = "s".repeat(43);
    const f = parseFragment(`#h=${"h".repeat(43)}&i=${secret}&m=m&k=${k.key}`);
    expect(f).toMatchObject({ invite: secret, mode: "meeting", key: k });
  });
});
