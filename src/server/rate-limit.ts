import "server-only";

/**
 * Fixed-window rate limiter held in process memory. Adequate for the
 * single-process LAN prototype only; production needs a shared store.
 */
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private limit: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  /** Returns true if the request is allowed. */
  take(key: string): boolean {
    const t = this.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= t) {
      if (this.hits.size > 10_000) this.prune(t);
      this.hits.set(key, { count: 1, resetAt: t + this.windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }

  private prune(t: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
  }
}

const g = globalThis as typeof globalThis & { __howdyLimits?: Record<string, RateLimiter> };
g.__howdyLimits ??= {
  createRoom: new RateLimiter(10, 60_000),
  join: new RateLimiter(30, 60_000),
  hostAction: new RateLimiter(60, 60_000),
};
export const limits = g.__howdyLimits as Record<"createRoom" | "join" | "hostAction", RateLimiter>;

/** server.mjs overwrites x-forwarded-for with the socket address, so it is not client-controlled here. */
export function clientKey(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
