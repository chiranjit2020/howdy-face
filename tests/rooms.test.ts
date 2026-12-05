import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { MemoryStore } = await import("@/server/store");
const { authorizeHost, authorizeJoin, createRoom, endRoom, ROOM_MAX_LIFETIME_MS } = await import("@/server/rooms");
const { RateLimiter } = await import("@/server/rate-limit");
const { grantFor, roleFor } = await import("@/server/livekit");
const { newSecret } = await import("@/server/secrets");

describe("room lifecycle", () => {
  it("admits the invite holder as a guest and the host secret as host", () => {
    const s = new MemoryStore();
    const r = createRoom("meeting", s);
    const guest = authorizeJoin(r.roomId, r.inviteSecret, s);
    const host = authorizeJoin(r.roomId, r.hostSecret, s);
    expect(guest).toMatchObject({ ok: true, isHost: false });
    expect(host).toMatchObject({ ok: true, isHost: true });
  });

  it("gives the same answer for an unknown room and a wrong secret (no enumeration)", () => {
    const s = new MemoryStore();
    const r = createRoom("meeting", s);
    expect(authorizeJoin(r.roomId, newSecret(), s)).toEqual({ ok: false, reason: "unavailable" });
    expect(authorizeJoin("A".repeat(22), r.inviteSecret, s)).toEqual({ ok: false, reason: "unavailable" });
  });

  it("does not let the invite secret act as host", () => {
    const s = new MemoryStore();
    const r = createRoom("meeting", s);
    expect(authorizeHost(r.roomId, r.inviteSecret, s)).toBeNull();
    expect(authorizeHost(r.roomId, r.hostSecret, s)).not.toBeNull();
  });

  it("rejects joins after the host ends the room", () => {
    const s = new MemoryStore();
    const r = createRoom("meeting", s);
    endRoom(r.roomId, s);
    expect(authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "ended" });
    expect(authorizeHost(r.roomId, r.hostSecret, s)).toBeNull();
  });

  it("expires rooms after the maximum lifetime", () => {
    let now = 1_000;
    const s = new MemoryStore(() => now);
    const r = createRoom("meeting", s, now);
    now += ROOM_MAX_LIFETIME_MS - 1;
    expect(authorizeJoin(r.roomId, r.inviteSecret, s).ok).toBe(true);
    now += 1;
    expect(authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "ended" });
  });

  it("generates unique high-entropy identifiers", () => {
    const s = new MemoryStore();
    const a = createRoom("meeting", s);
    const b = createRoom("meeting", s);
    expect(a.roomId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.inviteSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set([a.roomId, b.roomId, a.inviteSecret, b.inviteSecret, a.hostSecret, b.hostSecret]).size).toBe(6);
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
});

describe("rate limiter", () => {
  it("blocks after the limit and resets after the window", () => {
    let now = 0;
    const rl = new RateLimiter(2, 1000, () => now);
    expect(rl.take("ip")).toBe(true);
    expect(rl.take("ip")).toBe(true);
    expect(rl.take("ip")).toBe(false);
    expect(rl.take("other")).toBe(true);
    now = 1000;
    expect(rl.take("ip")).toBe(true);
  });
});
