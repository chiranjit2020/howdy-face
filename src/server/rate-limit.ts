import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { serverEnv } from "./env";
import { redisClient } from "./store";
import type { UpstashClient } from "./upstash";

/** Fixed-window limiter. `take` counts a hit; `blocked` only looks. */
export interface Limiter {
  take(key: string): Promise<boolean>;
  blocked(key: string): Promise<boolean>;
}

/** Process-memory limiter: correct for a single process only (LAN build, tests). */
export class MemoryLimiter implements Limiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private limit: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  async take(key: string) {
    const t = this.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= t) {
      if (this.hits.size > 10_000) this.prune(t);
      this.hits.set(key, { count: 1, resetAt: t + this.windowMs });
      return 1 <= this.limit;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }

  async blocked(key: string) {
    const entry = this.hits.get(key);
    return !!entry && entry.resetAt > this.now() && entry.count >= this.limit;
  }

  private prune(t: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
  }
}

// INCR and set the expiry on the first hit, atomically, in one command.
const INCR_SCRIPT = "local c=redis.call('INCR',KEYS[1]) if c==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end return c";

/** Shared limiter in Redis: holds across every serverless instance. */
export class RedisLimiter implements Limiter {
  constructor(
    private redis: UpstashClient,
    private name: string,
    private limit: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  private key(key: string) {
    return `hf:rl:${this.name}:${key}:${Math.floor(this.now() / this.windowMs)}`;
  }

  async take(key: string) {
    const count = await this.redis.exec<number>(["EVAL", INCR_SCRIPT, 1, this.key(key), this.windowMs]);
    return count <= this.limit;
  }

  async blocked(key: string) {
    const count = Number((await this.redis.exec<string | null>(["GET", this.key(key)])) ?? 0);
    return count >= this.limit;
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Limits from SECURITY.md §4. */
export const LIMITS = {
  createRoom: { limit: 10, windowMs: HOUR },
  createRoomGlobal: { limit: 300, windowMs: HOUR },
  join: { limit: 30, windowMs: 10 * MINUTE },
  joinFailed: { limit: 10, windowMs: 10 * MINUTE },
  hostAction: { limit: 60, windowMs: MINUTE },
  // A waiting guest checks in every 2 s for up to 10 min (300); room for a few on one network.
  requestPoll: { limit: 900, windowMs: 10 * MINUTE },
  hostCheck: { limit: 20, windowMs: MINUTE },
} as const;

export type LimitName = keyof typeof LIMITS;

const g = globalThis as typeof globalThis & { __howdyLimits?: Record<LimitName, Limiter>; __howdyIpKey?: string };

export function limits(): Record<LimitName, Limiter> {
  if (!g.__howdyLimits) {
    const redis = redisClient();
    const make = (name: LimitName): Limiter => {
      const { limit, windowMs } = LIMITS[name];
      return redis ? new RedisLimiter(redis, name, limit, windowMs) : new MemoryLimiter(limit, windowMs);
    };
    g.__howdyLimits = Object.fromEntries((Object.keys(LIMITS) as LimitName[]).map((n) => [n, make(n)])) as Record<LimitName, Limiter>;
  }
  return g.__howdyLimits;
}

/**
 * The caller's IP, hashed with a server key so counters never hold a raw IP.
 * On Vercel, X-Forwarded-For is set by Vercel and cannot be spoofed by the client.
 * On the LAN, server.mjs overwrites it with the socket address.
 */
export function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  g.__howdyIpKey ??= serverEnv().RATE_LIMIT_HMAC_KEY ?? randomBytes(32).toString("hex");
  return createHmac("sha256", g.__howdyIpKey).update(ip).digest("base64url").slice(0, 22);
}
