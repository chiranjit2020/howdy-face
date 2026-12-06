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
}

export const ENDED_MARKER_MS = 24 * 60 * 60 * 1000;

/** In-process store: correct only for a single server process (the LAN build and tests). */
export class MemoryStore implements EphemeralStore {
  private rooms = new Map<string, RoomRecord>();
  private ended = new Map<string, number>();
  private codes = new Map<string, { roomId: string; expiresAt: number }>();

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

  sweep() {
    const t = this.now();
    for (const [h, c] of this.codes) if (c.expiresAt <= t) this.codes.delete(h);
    for (const [id, r] of this.rooms) if (r.expiresAt <= t) void this.end(id);
    for (const [id, until] of this.ended) if (until <= t) this.ended.delete(id);
  }
}

const roomKey = (id: string) => `hf:room:${id}`;
const endedKey = (id: string) => `hf:ended:${id}`;
const codeKey = (hash: string) => `hf:code:${hash}`;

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
