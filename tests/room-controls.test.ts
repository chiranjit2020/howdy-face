import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { MemoryStore } = await import("@/server/store");
const rooms = await import("@/server/rooms");
const { authorizeCode, authorizeJoin, cancelJoinRequest, checkHostAbsence, createJoinRequest, createRoom, decideJoinRequest } = rooms;
const { endRoom, markHostPresent, pollJoinRequest, rotateInvite, setAskToJoin, waitingRequests } = rooms;
const { HOST_GRACE_MS, REQUEST_MAX_WAIT_MS, REQUEST_TTL_MS } = rooms;
const { mintToken } = await import("@/server/livekit");
const { newSecret } = await import("@/server/secrets");
const { modeFromCode } = await import("@/lib/invite-code");

async function roomWithWaiting(mode: "meeting" | "broadcast" = "meeting") {
  let now = 1_000;
  const s = new MemoryStore(() => now);
  const r = await createRoom(mode, s, now);
  const room = (await s.get(r.roomId))!;
  await setAskToJoin(room, true, s);
  return { s, r, clock: { get: () => now, add: (ms: number) => (now += ms) } };
}

describe("waiting room", () => {
  it("is off by default and the host can turn it on", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    expect((await s.get(r.roomId))!.askToJoin).toBeFalsy();
    await setAskToJoin((await s.get(r.roomId))!, true, s);
    expect((await s.get(r.roomId))!.askToJoin).toBe(true);
  });

  it("lists waiting guests to the host, oldest first", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const room = (await s.get(r.roomId))!;
    await createJoinRequest(room, "Asha", s, clock.get());
    clock.add(10);
    await createJoinRequest(room, "Ben", s, clock.get());
    expect((await waitingRequests(r.roomId, s)).map((q) => q.name)).toEqual(["Asha", "Ben"]);
  });

  it("lets an admitted guest in once, as a guest, with a fresh identity", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "waiting" });
    expect(await decideJoinRequest(r.roomId, requestId, true, s)).toBe(true);
    const first = await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get());
    expect(first.state).toBe("admitted");
    if (first.state === "admitted") expect(first.identity).toMatch(/^p_/);
    // The answer is collected once; a replay finds nothing.
    expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "expired" });
    expect(await waitingRequests(r.roomId, s)).toEqual([]);
  });

  it("tells a declined guest so, and the host cannot answer twice", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    expect(await decideJoinRequest(r.roomId, requestId, false, s)).toBe(true);
    expect(await decideJoinRequest(r.roomId, requestId, true, s)).toBe(false);
    expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "rejected" });
  });

  it("treats a wrong request secret exactly like an expired request, and leaves the real one alone", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    await decideJoinRequest(r.roomId, requestId, true, s);
    expect(await pollJoinRequest(r.roomId, requestId, newSecret(), s, clock.get())).toEqual({ state: "expired" });
    expect((await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).state).toBe("admitted");
  });

  it("drops a guest who stops checking in", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    clock.add(REQUEST_TTL_MS);
    expect(await waitingRequests(r.roomId, s)).toEqual([]);
    expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "expired" });
  });

  it("keeps a guest who checks in, but not past the maximum wait", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    while (clock.get() - 1_000 < REQUEST_MAX_WAIT_MS - 2_000) {
      clock.add(2_000);
      expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "waiting" });
    }
    clock.add(2_000);
    expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "expired" });
  });

  it("lets a guest cancel, but only with their own secret", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    await cancelJoinRequest(r.roomId, requestId, newSecret(), s);
    expect(await waitingRequests(r.roomId, s)).toHaveLength(1);
    await cancelJoinRequest(r.roomId, requestId, requestSecret, s);
    expect(await waitingRequests(r.roomId, s)).toEqual([]);
  });

  it("says ended to a waiting guest once the host ends the call", async () => {
    const { s, r, clock } = await roomWithWaiting();
    const { requestId, requestSecret } = await createJoinRequest((await s.get(r.roomId))!, "Asha", s, clock.get());
    await endRoom(r.roomId, s);
    expect(await pollJoinRequest(r.roomId, requestId, requestSecret, s, clock.get())).toEqual({ state: "ended" });
  });

  it("keeps requests of different rooms apart", async () => {
    const s = new MemoryStore();
    const a = await createRoom("meeting", s);
    const b = await createRoom("meeting", s);
    const { requestId } = await createJoinRequest((await s.get(a.roomId))!, "Asha", s);
    expect(await waitingRequests(b.roomId, s)).toEqual([]);
    expect(await decideJoinRequest(b.roomId, requestId, true, s)).toBe(false);
  });
});

describe("reset invite link", () => {
  it("stops the old link and code at once and admits the new one", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    const fresh = await rotateInvite((await s.get(r.roomId))!, s);
    expect(fresh).not.toBe(r.inviteSecret);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "unavailable" });
    expect(await authorizeCode(r.inviteSecret, s)).toEqual({ ok: false, reason: "unavailable" });
    expect(await authorizeJoin(r.roomId, fresh, s)).toMatchObject({ ok: true, isHost: false });
    expect(await authorizeCode(fresh, s)).toMatchObject({ ok: true, isHost: false });
  });

  it("keeps the host secret and the room's settings", async () => {
    const s = new MemoryStore();
    const r = await createRoom("broadcast", s);
    await setAskToJoin((await s.get(r.roomId))!, true, s);
    const fresh = await rotateInvite((await s.get(r.roomId))!, s);
    expect(modeFromCode(fresh)).toBe("broadcast"); // the mode carries over in the code
    expect(await authorizeJoin(r.roomId, r.hostSecret, s)).toMatchObject({ ok: true, isHost: true });
    expect((await s.get(r.roomId))!.askToJoin).toBe(true);
  });
});

describe("host absence (D7)", () => {
  it("never ends a meeting for host absence", async () => {
    const s = new MemoryStore();
    const r = await createRoom("meeting", s);
    await markHostPresent((await s.get(r.roomId))!, s);
    expect(await checkHostAbsence(r.roomId, false, s, 0)).toBe("ok");
    expect(await checkHostAbsence(r.roomId, false, s, HOST_GRACE_MS * 10)).toBe("ok");
  });

  it("does not end a broadcast whose host never arrived", async () => {
    const s = new MemoryStore();
    const r = await createRoom("broadcast", s);
    expect(await checkHostAbsence(r.roomId, false, s, HOST_GRACE_MS * 10)).toBe("ok");
  });

  it("ends a broadcast once the host has been gone for the grace period", async () => {
    const s = new MemoryStore();
    const r = await createRoom("broadcast", s);
    await markHostPresent((await s.get(r.roomId))!, s, 5);
    expect(await checkHostAbsence(r.roomId, false, s, 1_000)).toBe("waiting");
    expect(await checkHostAbsence(r.roomId, false, s, 1_000 + HOST_GRACE_MS - 1)).toBe("waiting");
    expect(await checkHostAbsence(r.roomId, false, s, 1_000 + HOST_GRACE_MS)).toBe("end");
  });

  it("restarts the clock when the host comes back", async () => {
    const s = new MemoryStore();
    const r = await createRoom("broadcast", s);
    await markHostPresent((await s.get(r.roomId))!, s, 5);
    await checkHostAbsence(r.roomId, false, s, 1_000);
    expect(await checkHostAbsence(r.roomId, true, s, 60_000)).toBe("ok");
    expect(await checkHostAbsence(r.roomId, false, s, 1_000 + HOST_GRACE_MS)).toBe("waiting");
  });

  it("clears the clock when the host rejoins through the join route", async () => {
    const s = new MemoryStore();
    const r = await createRoom("broadcast", s);
    await markHostPresent((await s.get(r.roomId))!, s, 5);
    await checkHostAbsence(r.roomId, false, s, 1_000);
    await markHostPresent((await s.get(r.roomId))!, s, 50_000);
    expect(await checkHostAbsence(r.roomId, false, s, 1_000 + HOST_GRACE_MS)).toBe("waiting");
  });

  it("reports ended for a room that is already gone", async () => {
    const s = new MemoryStore();
    const r = await createRoom("broadcast", s);
    await endRoom(r.roomId, s);
    expect(await checkHostAbsence(r.roomId, false, s)).toBe("ended");
  });
});

describe("names stay out of LiveKit (D10)", () => {
  it("mints join tokens without a display name", async () => {
    vi.stubEnv("LIVEKIT_API_KEY", "test-key");
    vi.stubEnv("LIVEKIT_API_SECRET", "s".repeat(40));
    const jwt = await mintToken({ roomId: "A".repeat(22), identity: "p_abc", role: "participant" });
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString()) as Record<string, unknown>;
    expect(claims.name).toBeUndefined();
    expect(claims.sub).toBe("p_abc");
    vi.unstubAllEnvs();
  });
});
