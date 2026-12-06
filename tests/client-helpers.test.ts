import { describe, expect, it } from "vitest";
import { inviteUrl, parseFragment, pathFromInviteLink } from "@/lib/fragment";
import { formatCode, normalizeCode } from "@/lib/invite-code";
import { displayNameSchema } from "@/lib/validation";
import { classifyMediaError } from "@/features/media-devices/errors";
import { bento } from "@/components/room/grid";

const secret = "a".repeat(43);
const roomId = "b".repeat(22);

describe("invite fragments", () => {
  it("round-trips an invite URL", () => {
    const url = inviteUrl("https://x.test", roomId, secret, "broadcast");
    expect(url).toBe(`https://x.test/r/${roomId}#i=${secret}&m=b`);
    expect(parseFragment(new URL(url).hash)).toEqual({ invite: secret, mode: "broadcast" });
  });

  it("ignores malformed secrets", () => {
    expect(parseFragment("#i=short&h=<script>")).toEqual({});
  });

  it("only accepts same-origin, complete invite links", () => {
    const origin = "https://x.test";
    expect(pathFromInviteLink(`${origin}/r/${roomId}#i=${secret}`, origin)).toBe(`/r/${roomId}#i=${secret}`);
    expect(pathFromInviteLink(`https://evil.test/r/${roomId}#i=${secret}`, origin)).toBeNull();
    expect(pathFromInviteLink(`${origin}/r/${roomId}`, origin)).toBeNull();
    expect(pathFromInviteLink("not a url at all", origin)).toBeNull();
  });
});

describe("short invite links", () => {
  const origin = "https://face.test";
  const code = "kmtpwqrsbhdz";

  it("shares a short, readable link", () => {
    expect(inviteUrl(origin, roomId, code, "meeting")).toBe("https://face.test/kmtp-wqrs-bhdz");
    expect(formatCode(code)).toBe("kmtp-wqrs-bhdz");
  });

  it("accepts the code however it is typed, and nothing that isn't one", () => {
    expect(normalizeCode("KMTP WQRS BHDZ")).toBe(code);
    expect(normalizeCode("kmtp-wqrs-bhdz")).toBe(code);
    expect(normalizeCode("kmtp-wqrs-bhd")).toBeNull(); // too short
    expect(normalizeCode("kmtp-wqrs-bhdo")).toBeNull(); // o is never used
  });

  it("opens a pasted short link or bare code, but not another site's", () => {
    expect(pathFromInviteLink("https://face.test/kmtp-wqrs-bhdz", origin)).toBe("/kmtp-wqrs-bhdz");
    expect(pathFromInviteLink("face.test/kmtp-wqrs-bhdz", origin)).toBe("/kmtp-wqrs-bhdz");
    expect(pathFromInviteLink("kmtpwqrsbhdz", origin)).toBe("/kmtp-wqrs-bhdz");
    expect(pathFromInviteLink("https://evil.test/kmtp-wqrs-bhdz", origin)).toBeNull();
  });

  it("keeps the code when the host's link carries it", () => {
    expect(parseFragment(`#h=${secret}&i=${code}&m=m`)).toEqual({ host: secret, invite: code, mode: "meeting" });
  });
});

describe("display names", () => {
  it("strips control and bidi characters and collapses whitespace", () => {
    expect(displayNameSchema.parse("  Ana\u202E  \u0007Lee ")).toBe("Ana Lee");
  });
  it("rejects empty and overlong names", () => {
    expect(displayNameSchema.safeParse("   ").success).toBe(false);
    expect(displayNameSchema.safeParse("x".repeat(41)).success).toBe(false);
  });
});

describe("media errors", () => {
  it("classifies common getUserMedia failures", () => {
    expect(classifyMediaError({ name: "NotAllowedError" })).toBe("denied");
    expect(classifyMediaError({ name: "NotFoundError" })).toBe("not-found");
    expect(classifyMediaError({ name: "NotReadableError" })).toBe("in-use");
    expect(classifyMediaError(null)).toBe("unknown");
  });
});

describe("bento layout", () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  it("places everyone, with no overlaps and no gaps, upright and sideways", () => {
    for (const portrait of [true, false]) {
      for (let n = 1; n <= 12; n++) {
        const rects = bento(n, portrait);
        expect(rects).toHaveLength(n);
        // No gaps: the areas add up to the whole stage, and nothing spills outside it.
        expect(near(rects.reduce((s, r) => s + r.w * r.h, 0), 1)).toBe(true);
        for (const r of rects) expect(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9).toBe(true);
        // No overlaps.
        for (let i = 0; i < n; i++)
          for (let j = i + 1; j < n; j++) {
            const [a, b] = [rects[i]!, rects[j]!];
            const overlapW = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const overlapH = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            expect(overlapW > 1e-9 && overlapH > 1e-9).toBe(false);
          }
      }
    }
  });
  it("gives the speaker the biggest tile: on top upright, on the left sideways", () => {
    for (let n = 3; n <= 12; n++) {
      for (const portrait of [true, false]) {
        const [first, ...rest] = bento(n, portrait);
        expect(rest.every((r) => r.w * r.h < first!.w * first!.h)).toBe(true);
        expect(portrait ? first!.w : first!.h).toBe(1);
      }
    }
  });
  it("widens the last row instead of leaving a hole", () => {
    // Upright, 3 others in 2 columns: two side by side, then one full width.
    const rects = bento(4, true).slice(1);
    expect(rects.map((r) => r.w)).toEqual([0.5, 0.5, 1]);
  });
});

describe("call duration", async () => {
  const { callStart, formatDuration } = await import("@/lib/duration");
  it("reads like a phone's call timer", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(42_900)).toBe("0:42");
    expect(formatDuration(12 * 60_000 + 5_000)).toBe("12:05");
    expect(formatDuration(3_600_000 + 2 * 60_000 + 9_000)).toBe("1:02:09");
    expect(formatDuration(-5_000)).toBe("0:00");
  });
  it("starts when the second person arrives, the same for everyone", () => {
    const t = (s: number) => new Date(s * 1000);
    expect(callStart([t(100)])).toBeNull();
    expect(callStart([t(300), t(100), undefined, t(200)])).toBe(200_000);
    expect(callStart([undefined, t(100)])).toBeNull();
  });
});
