import { describe, expect, it } from "vitest";
import { inviteUrl, parseFragment, pathFromInviteLink } from "@/lib/fragment";
import { formatCode, normalizeCode } from "@/lib/invite-code";
import { displayNameSchema } from "@/lib/validation";
import { classifyMediaError } from "@/features/media-devices/errors";
import { gridShape } from "@/components/room/grid";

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

describe("grid shape", () => {
  it("fits every tile", () => {
    for (const portrait of [true, false]) {
      for (let n = 1; n <= 16; n++) {
        const { cols, rows } = gridShape(n, portrait);
        expect(cols * rows).toBeGreaterThanOrEqual(n);
      }
    }
  });
  it("stacks two people vertically on a portrait phone", () => {
    expect(gridShape(2, true)).toEqual({ cols: 1, rows: 2 });
    expect(gridShape(2, false)).toEqual({ cols: 2, rows: 1 });
  });
});
