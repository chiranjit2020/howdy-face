import { describe, expect, it } from "vitest";
import { inviteUrl, parseFragment, pathFromInviteLink } from "@/lib/fragment";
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
