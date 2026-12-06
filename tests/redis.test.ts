import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { UpstashClient } = await import("@/server/upstash");
const { RedisStore, ENDED_MARKER_MS } = await import("@/server/store");
const { RedisLimiter } = await import("@/server/rate-limit");
const { createRoom, authorizeJoin, endRoom, ROOM_MAX_LIFETIME_MS } = await import("@/server/rooms");
const { createJoinRequest, decideJoinRequest, pollJoinRequest, rotateInvite, waitingRequests, REQUEST_TTL_MS } = await import("@/server/rooms");

/**
 * A tiny stand-in for Upstash's REST API that implements the commands we use,
 * with a controllable clock, so the request format and the expiry rules are tested
 * without the network.
 */
function fakeUpstash(now: () => number) {
  const data = new Map<string, { value: string; expiresAt?: number }>();
  const live = (k: string) => {
    const e = data.get(k);
    if (e?.expiresAt !== undefined && e.expiresAt <= now()) data.delete(k);
    return data.get(k);
  };
  const run = (cmd: (string | number)[]): unknown => {
    const args = cmd.map(String);
    const name = args[0] ?? "";
    const a = args.slice(1) as [string, string, string, string, ...string[]];
    switch (name.toUpperCase()) {
      case "SET": {
        const px = a.indexOf("PX");
        data.set(a[0], { value: a[1], expiresAt: px >= 0 ? now() + Number(a[px + 1]) : undefined });
        return "OK";
      }
      case "GET":
        return live(a[0])?.value ?? null;
      case "DEL":
        return data.delete(a[0]) ? 1 : 0;
      case "EXISTS":
        return live(a[0]) ? 1 : 0;
      // Sets are kept as JSON arrays; enough for the waiting-room index.
      case "SADD":
      case "SREM": {
        const e = live(a[0]);
        const set = new Set<string>(e ? (JSON.parse(e.value) as string[]) : []);
        const members = args.slice(2);
        for (const m of members) if (name.toUpperCase() === "SADD") set.add(m); else set.delete(m);
        if (set.size) data.set(a[0], { value: JSON.stringify([...set]), expiresAt: e?.expiresAt });
        else data.delete(a[0]);
        return members.length;
      }
      case "SMEMBERS": {
        const e = live(a[0]);
        return e ? (JSON.parse(e.value) as string[]) : [];
      }
      case "MGET":
        return args.slice(1).map((k) => live(k)?.value ?? null);
      case "PEXPIRE": {
        const e = live(a[0]);
        if (!e) return 0;
        e.expiresAt = now() + Number(a[1]);
        return 1;
      }
      case "EVAL": {
        // Our INCR-with-expiry script: EVAL script 1 key windowMs
        const key = a[2];
        const e = live(key);
        const count = (e ? Number(e.value) : 0) + 1;
        data.set(key, { value: String(count), expiresAt: e?.expiresAt ?? now() + Number(a[3]) });
        return count;
      }
      default:
        throw new Error(`unsupported ${name}`);
    }
  };
  const requests: { path: string; auth: string | null }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({ path: url.pathname, auth: new Headers(init?.headers).get("authorization") });
    const body = JSON.parse(String(init?.body)) as (string | number)[] | (string | number)[][];
    const out = url.pathname.endsWith("/pipeline")
      ? (body as (string | number)[][]).map((c) => ({ result: run(c) }))
      : { result: run(body as (string | number)[]) };
    return new Response(JSON.stringify(out), { status: 200 });
  }) as typeof fetch;
  return { client: new UpstashClient("https://fake.upstash.io", "token-123456789012345", fetchImpl), data, requests };
}

describe("Upstash client", () => {
  it("sends the bearer token and uses the pipeline endpoint", async () => {
    const f = fakeUpstash(() => 0);
    await f.client.exec(["SET", "a", "1"]);
    await f.client.pipeline([["GET", "a"], ["DEL", "a"]]);
    expect(f.requests).toEqual([
      { path: "/", auth: "Bearer token-123456789012345" },
      { path: "/pipeline", auth: "Bearer token-123456789012345" },
    ]);
  });

  it("raises Redis errors instead of returning them as data", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ error: "WRONGTYPE" }))) as unknown as typeof fetch;
    const client = new UpstashClient("https://x", "t".repeat(20), fetchImpl);
    await expect(client.exec(["GET", "k"])).rejects.toThrow("WRONGTYPE");
  });
});

describe("Redis room store", () => {
  it("runs the full room lifecycle, with every key expiring on its own", async () => {
    let now = 1_000_000;
    const f = fakeUpstash(() => now);
    const s = new RedisStore(f.client, () => now);
    const r = await createRoom("broadcast", s, now);

    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toMatchObject({ ok: true, isHost: false });
    for (const [key, entry] of f.data) {
      expect(entry.expiresAt, key).toBeDefined();
      expect(entry.value).not.toContain(r.inviteSecret);
      expect(entry.value).not.toContain(r.hostSecret);
    }

    await endRoom(r.roomId, s);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "ended" });

    now += ENDED_MARKER_MS;
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "unavailable" });
    expect([...f.data.keys()].filter((k) => f.data.get(k)!.expiresAt! > now)).toEqual([]);
  });

  it("forgets a room when its lifetime runs out, even if nobody ends it", async () => {
    let now = 0;
    const f = fakeUpstash(() => now);
    const s = new RedisStore(f.client, () => now);
    const r = await createRoom("meeting", s, now);
    now += ROOM_MAX_LIFETIME_MS;
    expect((await authorizeJoin(r.roomId, r.inviteSecret, s)).ok).toBe(false);
  });
});

describe("Redis waiting room", () => {
  it("lists, admits and forgets join requests, every key expiring on its own", async () => {
    let now = 1_000_000;
    const f = fakeUpstash(() => now);
    const s = new RedisStore(f.client, () => now);
    const r = await createRoom("meeting", s, now);
    const room = (await s.get(r.roomId))!;
    const a = await createJoinRequest(room, "Asha", s, now);
    now += 5;
    const b = await createJoinRequest(room, "Ben", s, now);
    expect((await waitingRequests(r.roomId, s)).map((q) => q.name)).toEqual(["Asha", "Ben"]);
    for (const [key, entry] of f.data) {
      expect(entry.expiresAt, key).toBeDefined();
      expect(entry.value).not.toContain(a.requestSecret);
    }

    await decideJoinRequest(r.roomId, a.requestId, true, s);
    expect((await pollJoinRequest(r.roomId, a.requestId, a.requestSecret, s, now)).state).toBe("admitted");
    expect((await waitingRequests(r.roomId, s)).map((q) => q.name)).toEqual(["Ben"]);

    // Ben stops checking in: his request lapses and leaves the index.
    now += REQUEST_TTL_MS;
    expect(await waitingRequests(r.roomId, s)).toEqual([]);
    expect(await pollJoinRequest(r.roomId, b.requestId, b.requestSecret, s, now)).toEqual({ state: "expired" });
  });

  it("resets the invite: the old code's key is deleted", async () => {
    const f = fakeUpstash(() => 0);
    const s = new RedisStore(f.client, () => 0);
    const r = await createRoom("meeting", s, 0);
    const fresh = await rotateInvite((await s.get(r.roomId))!, s);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "unavailable" });
    expect(await authorizeJoin(r.roomId, fresh, s)).toMatchObject({ ok: true, isHost: false });
    expect([...f.data.keys()].filter((k) => k.startsWith("hf:code:"))).toHaveLength(1);
  });
});

describe("Redis rate limiter", () => {
  it("counts across calls, blocks at the limit, and starts over in the next window", async () => {
    let now = 0;
    const f = fakeUpstash(() => now);
    const rl = new RedisLimiter(f.client, "join", 3, 60_000, () => now);
    expect(await rl.take("ip-hash")).toBe(true);
    expect(await rl.take("ip-hash")).toBe(true);
    expect(await rl.blocked("ip-hash")).toBe(false);
    expect(await rl.take("ip-hash")).toBe(true);
    expect(await rl.blocked("ip-hash")).toBe(true);
    expect(await rl.take("ip-hash")).toBe(false);
    expect(await rl.take("someone-else")).toBe(true);
    now += 60_000;
    expect(await rl.take("ip-hash")).toBe(true);
  });

  it("never puts an expiry-less key in Redis", async () => {
    const f = fakeUpstash(() => 0);
    const rl = new RedisLimiter(f.client, "createRoom", 10, 3_600_000, () => 0);
    await rl.take("k");
    for (const entry of f.data.values()) expect(entry.expiresAt).toBeDefined();
  });
});

// Opt-in check against the real database: HF_LIVE_REDIS=1 with the Upstash env vars set.
describe.runIf(process.env.HF_LIVE_REDIS === "1")("live Upstash", () => {
  it("round-trips a room and a rate-limit counter", async () => {
    const client = new UpstashClient(process.env.UPSTASH_REDIS_REST_URL!, process.env.UPSTASH_REDIS_REST_TOKEN!);
    const s = new RedisStore(client);
    const r = await createRoom("meeting", s);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toMatchObject({ ok: true });
    await endRoom(r.roomId, s);
    expect(await authorizeJoin(r.roomId, r.inviteSecret, s)).toEqual({ ok: false, reason: "ended" });
    const rl = new RedisLimiter(client, "test", 1, 5_000);
    expect(await rl.take(r.roomId)).toBe(true);
    expect(await rl.take(r.roomId)).toBe(false);
  });
});
