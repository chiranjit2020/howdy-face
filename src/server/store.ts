import "server-only";
import type { RoomMode } from "@/lib/validation";
import { serverEnv } from "./env";
import { UpstashClient } from "./upstash";

export interface RoomRecord {
  roomId: string;
  mode: RoomMode;
  /** SHA-256 of the secrets, hex. The secrets themselves are never stored. */
  hostKeyHash: string;
  inviteHash: string;
  createdAt: number;
  expiresAt: number;
  /** Waiting room: guests wait for the host to let them in. Off unless the host turns it on. */
  askToJoin?: boolean;
  /** When the host first joined. A broadcast whose host never arrived is not ended for host absence. */
  hostJoinedAt?: number;
  /**
   * End-to-end encrypted: the apps hold a key the server never sees. Only this flag is stored,
   * so a guest whose link lost its key is told so instead of joining to black tiles.
   * Absent on rooms made before encryption existed.
   */
  e2ee?: boolean;
}

/** A guest waiting for the host. Lives about 30 s past the guest's last check-in. */
export interface JoinRequest {
  requestId: string;
  /** SHA-256 of the guest's request secret, so only that guest can collect the answer. */
  secretHash: string;
  /** Shown to the host only. Kept here briefly, never sent to LiveKit. */
  name: string;
  createdAt: number;
  status: "waiting" | "admitted" | "rejected";
}

/**
 * Short-lived room state. Every entry expires on its own, so nothing outlives the
 * room even if a cleanup step (host action, webhook) never happens.
 */
export interface EphemeralStore {
  put(room: RoomRecord): Promise<void>;
  get(roomId: string): Promise<RoomRecord | undefined>;
  /** Deletes the room and leaves an "ended" marker so old links say "ended", not "invalid". */
  end(roomId: string): Promise<void>;
  isEnded(roomId: string): Promise<boolean>;
  /**
   * Points a short invite code (by its hash, never the code itself) at a room until the room's
   * expiry. Returns false if that code is already taken.
   */
  putCode(codeHash: string, roomId: string, expiresAt: number): Promise<boolean>;
  roomIdForCode(codeHash: string): Promise<string | undefined>;
  deleteCode(codeHash: string): Promise<void>;

  putRequest(roomId: string, req: JoinRequest, ttlMs: number): Promise<void>;
  getRequest(roomId: string, requestId: string): Promise<JoinRequest | undefined>;
  deleteRequest(roomId: string, requestId: string): Promise<void>;
  /** Live requests of a room, oldest first. */
  listRequests(roomId: string): Promise<JoinRequest[]>;

  /** When the room's host was first found missing; undefined while the host is there. */
  hostGoneSince(roomId: string): Promise<number | undefined>;
  setHostGone(roomId: string, since: number | null): Promise<void>;
}

export const ENDED_MARKER_MS = 24 * 60 * 60 * 1000;

/** In-process store: correct only for a single server process (the LAN build and tests). */
export class MemoryStore implements EphemeralStore {
  private rooms = new Map<string, RoomRecord>();
  private ended = new Map<string, number>();
  private codes = new Map<string, { roomId: string; expiresAt: number }>();
  private requests = new Map<string, { req: JoinRequest; expiresAt: number }>();
  private hostGone = new Map<string, number>();

  constructor(private now: () => number = Date.now) {}

  async put(room: RoomRecord) {
    this.rooms.set(room.roomId, { ...room });
  }

  async get(roomId: string) {
    const room = this.rooms.get(roomId);
    if (room && room.expiresAt <= this.now()) {
      await this.end(roomId);
      return undefined;
    }
    return room && { ...room };
  }

  async end(roomId: string) {
    this.rooms.delete(roomId);
    this.ended.set(roomId, this.now() + ENDED_MARKER_MS);
  }

  async isEnded(roomId: string) {
    const until = this.ended.get(roomId);
    if (until === undefined) return false;
    if (until <= this.now()) {
      this.ended.delete(roomId);
      return false;
    }
    return true;
  }

  async putCode(codeHash: string, roomId: string, expiresAt: number) {
    const existing = this.codes.get(codeHash);
    if (existing && existing.expiresAt > this.now()) return false;
    this.codes.set(codeHash, { roomId, expiresAt });
    return true;
  }

  async roomIdForCode(codeHash: string) {
    const c = this.codes.get(codeHash);
    return c && c.expiresAt > this.now() ? c.roomId : undefined;
  }

  async deleteCode(codeHash: string) {
    this.codes.delete(codeHash);
  }

  async putRequest(roomId: string, req: JoinRequest, ttlMs: number) {
    this.requests.set(`${roomId}:${req.requestId}`, { req: { ...req }, expiresAt: this.now() + ttlMs });
  }

  async getRequest(roomId: string, requestId: string) {
    const r = this.requests.get(`${roomId}:${requestId}`);
    return r && r.expiresAt > this.now() ? { ...r.req } : undefined;
  }

  async deleteRequest(roomId: string, requestId: string) {
    this.requests.delete(`${roomId}:${requestId}`);
  }

  async listRequests(roomId: string) {
    const t = this.now();
    return [...this.requests.entries()]
      .filter(([k, r]) => k.startsWith(`${roomId}:`) && r.expiresAt > t)
      .map(([, r]) => ({ ...r.req }))
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  async hostGoneSince(roomId: string) {
    return this.hostGone.get(roomId);
  }

  async setHostGone(roomId: string, since: number | null) {
    if (since === null) this.hostGone.delete(roomId);
    else this.hostGone.set(roomId, since);
  }

  sweep() {
    const t = this.now();
    for (const [k, r] of this.requests) if (r.expiresAt <= t) this.requests.delete(k);
    for (const [h, c] of this.codes) if (c.expiresAt <= t) this.codes.delete(h);
    for (const [id, r] of this.rooms) if (r.expiresAt <= t) void this.end(id);
    for (const [id, until] of this.ended) if (until <= t) this.ended.delete(id);
  }
}

const roomKey = (id: string) => `hf:room:${id}`;
const endedKey = (id: string) => `hf:ended:${id}`;
const codeKey = (hash: string) => `hf:code:${hash}`;
const requestKey = (roomId: string, id: string) => `hf:req:${roomId}:${id}`;
const requestIndexKey = (roomId: string) => `hf:reqs:${roomId}`;
const hostGoneKey = (roomId: string) => `hf:hostgone:${roomId}`;
/** Index and marker entries outlive no room: 4 h covers the longest room. */
const ROOM_SCOPED_TTL_MS = 4 * 60 * 60 * 1000;

/** Shared store in Upstash Redis, for serverless deployments with many instances. */
export class RedisStore implements EphemeralStore {
  constructor(
    private redis: UpstashClient,
    private now: () => number = Date.now,
  ) {}

  async put(room: RoomRecord) {
    const ttl = room.expiresAt - this.now();
    if (ttl <= 0) return;
    await this.redis.exec(["SET", roomKey(room.roomId), JSON.stringify(room), "PX", ttl]);
  }

  async get(roomId: string) {
    const raw = await this.redis.exec<string | null>(["GET", roomKey(roomId)]);
    return raw ? (JSON.parse(raw) as RoomRecord) : undefined;
  }

  async end(roomId: string) {
    await this.redis.pipeline([
      ["DEL", roomKey(roomId)],
      ["SET", endedKey(roomId), "1", "PX", ENDED_MARKER_MS],
    ]);
  }

  async isEnded(roomId: string) {
    return (await this.redis.exec<number>(["EXISTS", endedKey(roomId)])) === 1;
  }

  async putCode(codeHash: string, roomId: string, expiresAt: number) {
    const ttl = expiresAt - this.now();
    if (ttl <= 0) return false;
    return (await this.redis.exec<string | null>(["SET", codeKey(codeHash), roomId, "PX", ttl, "NX"])) === "OK";
  }

  async roomIdForCode(codeHash: string) {
    return (await this.redis.exec<string | null>(["GET", codeKey(codeHash)])) ?? undefined;
  }

  async deleteCode(codeHash: string) {
    await this.redis.exec(["DEL", codeKey(codeHash)]);
  }

  async putRequest(roomId: string, req: JoinRequest, ttlMs: number) {
    await this.redis.pipeline([
      ["SET", requestKey(roomId, req.requestId), JSON.stringify(req), "PX", ttlMs],
      ["SADD", requestIndexKey(roomId), req.requestId],
      ["PEXPIRE", requestIndexKey(roomId), ROOM_SCOPED_TTL_MS],
    ]);
  }

  async getRequest(roomId: string, requestId: string) {
    const raw = await this.redis.exec<string | null>(["GET", requestKey(roomId, requestId)]);
    return raw ? (JSON.parse(raw) as JoinRequest) : undefined;
  }

  async deleteRequest(roomId: string, requestId: string) {
    await this.redis.pipeline([
      ["DEL", requestKey(roomId, requestId)],
      ["SREM", requestIndexKey(roomId), requestId],
    ]);
  }

  async listRequests(roomId: string) {
    const ids = await this.redis.exec<string[]>(["SMEMBERS", requestIndexKey(roomId)]);
    if (!ids.length) return [];
    const raws = await this.redis.exec<(string | null)[]>(["MGET", ...ids.map((id) => requestKey(roomId, id))]);
    const gone = ids.filter((_, i) => !raws[i]);
    // Requests that expired on their own leave the index here.
    if (gone.length) await this.redis.exec(["SREM", requestIndexKey(roomId), ...gone]);
    return raws
      .filter((r): r is string => !!r)
      .map((r) => JSON.parse(r) as JoinRequest)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  async hostGoneSince(roomId: string) {
    const v = await this.redis.exec<string | null>(["GET", hostGoneKey(roomId)]);
    return v ? Number(v) : undefined;
  }

  async setHostGone(roomId: string, since: number | null) {
    if (since === null) await this.redis.exec(["DEL", hostGoneKey(roomId)]);
    else await this.redis.exec(["SET", hostGoneKey(roomId), String(since), "PX", ROOM_SCOPED_TTL_MS]);
  }
}

// One instance per server process, surviving Next.js module reloads in dev.
const g = globalThis as typeof globalThis & { __howdyStore?: EphemeralStore; __howdyRedis?: UpstashClient };

export function redisClient(): UpstashClient | undefined {
  const env = serverEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) return undefined;
  g.__howdyRedis ??= new UpstashClient(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN);
  return g.__howdyRedis;
}

export function store(): EphemeralStore {
  if (!g.__howdyStore) {
    const redis = redisClient();
    if (redis) g.__howdyStore = new RedisStore(redis);
    else {
      const mem = new MemoryStore();
      setInterval(() => mem.sweep(), 60_000).unref();
      g.__howdyStore = mem;
    }
  }
  return g.__howdyStore;
}
