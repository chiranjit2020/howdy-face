import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { MemoryStore } = await import("@/server/store");
const { authorizeHost, authorizeJoin, createRoom, endRoom, ROOM_MAX_LIFETIME_MS } = await import("@/server/rooms");
const { MemoryLimiter } = await import("@/server/rate-limit");
const { grantFor, roleFor, mintToken, TOKEN_TTL_SECONDS } = await import("@/server/livekit");
const { newSecret, hashSecret, secretMatches } = await import("@/server/secrets");

describe("room lifecycle", () => {
  it("admits the invite holder as a guest and the host secret as host", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toMatchObject({ ok: true, isHost: false });
    expect(await authorizeJoin(r.roomId, r.hostSecret, s)).toMatchObject({ ok: true, isHost: true });
  });

  it("gives the same answer for an unknown room and a wrong secret (no enumeration)", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    expect(await authorizeJoin(r.roomId, newSecret(), s)).toEqual({ ok: false, reason: "unavailable" });
    expect(await authorizeJoin("A".repeat(22), r.inviteSecret, s)).toEqual({ ok: false, reason: "unavailable" });
  });

  it("does not let the invite secret act as host", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    expect(await authorizeHost(r.roomId, r.inviteSecret, s)).toBeNull();
    expect(await authorizeHost(r.roomId, r.hostSecret, s)).not.toBeNull();
  });

  it("rejects joins after the host ends the room", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    await endRoom(r.roomId, s);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "ended" });
    expect(await authorizeHost(r.roomId, r.hostSecret, s)).toBeNull();
  });

  it("expires rooms after the maximum lifetime", async () => {
    let now = 1_000;
    const s = new MemoryStore(() => now);
    const r = await createRoom("meeting", s, now);
    now += ROOM_MAX_LIFETIME_MS - 1;
    expect((await authorizeJoin(r.roomId, r.inviteSecret, s)).ok).toBe(true);
    now += 1;
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "ended" });
  });

  it("generates unique high-entropy identifiers", async () => {
    const s = new MemoryStore();
    const a = await createRoom("meeting", s);
    const b = await createRoom("meeting", s);
    expect(a.roomId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.inviteSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set([a.roomId, b.roomId, a.inviteSecret, b.inviteSecret, a.hostSecret, b.hostSecret]).size).toBe(6);
  });

  it("stores only hashes of the secrets", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    const stored = JSON.stringify(await s.get(r.roomId));
    expect(stored).not.toContain(r.inviteSecret);
    expect(stored).not.toContain(r.hostSecret);
    expect(secretMatches(r.inviteSecret, hashSecret(r.inviteSecret))).toBe(true);
    expect(secretMatches(newSecret(), hashSecret(r.inviteSecret))).toBe(false);
  });
});

describe("roles and grants", () => {
  it("makes broadcast guests viewers who cannot publish", () => {
    expect(roleFor(false, "broadcast")).toBe("viewer");
    expect(roleFor(false, "meeting")).toBe("participant");
    expect(roleFor(true, "broadcast")).toBe("host");
    const g = grantFor("room", "viewer");
    expect(g.canPublish).toBe(false);
    expect(g.canPublishData).toBe(false);
    expect(g.canSubscribe).toBe(true);
  });

  it("never grants roomAdmin and scopes the token to one room", () => {
    for (const role of ["host", "participant", "viewer"] as const) {
      const g = grantFor("room-1", role);
      expect(g.roomAdmin).toBeUndefined();
      expect(g.room).toBe("room-1");
    }
  });

  it("issues join tokens that expire within 2 minutes", async () => {
    vi.stubEnv("LIVEKIT_API_KEY", "test-key");
    vi.stubEnv("LIVEKIT_API_SECRET", "x".repeat(40));
    const jwt = await mintToken({ roomId: "A".repeat(22), identity: "p_abc", name: "Asha", role: "participant" });
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString()) as { exp: number; nbf?: number; iat?: number };
    const issued = claims.nbf ?? claims.iat ?? Math.floor(Date.now() / 1000);
    expect(claims.exp - issued).toBeLessThanOrEqual(TOKEN_TTL_SECONDS);
    expect(TOKEN_TTL_SECONDS).toBeLessThanOrEqual(120);
    vi.unstubAllEnvs();
  });
});

describe("memory rate limiter", () => {
  it("blocks after the limit and resets after the window", async () => {
    let now = 0;
    const rl = new MemoryLimiter(2, 1000, () => now);
    expect(await rl.take("ip")).toBe(true);
    expect(await rl.take("ip")).toBe(true);
    expect(await rl.blocked("ip")).toBe(true);
    expect(await rl.take("ip")).toBe(false);
    expect(await rl.take("other")).toBe(true);
    now = 1000;
    expect(await rl.blocked("ip")).toBe(false);
    expect(await rl.take("ip")).toBe(true);
  });
});
