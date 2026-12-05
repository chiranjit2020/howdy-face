import "server-only";

export type RedisArg = string | number;

/**
 * Minimal client for Upstash's Redis REST API (https://upstash.com/docs/redis/features/restapi).
 * A few lines of fetch instead of a dependency: we use only single commands and pipelines.
 */
export class UpstashClient {
  constructor(
    private url: string,
    private token: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private async post(path: string, body: unknown): Promise<unknown> {
    const res = await this.fetchImpl(this.url + path, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Redis HTTP ${res.status}`);
    return res.json();
  }

  async exec<T = unknown>(cmd: RedisArg[]): Promise<T> {
    const out = (await this.post("", cmd)) as { result?: T; error?: string };
    if (out.error) throw new Error(`Redis error: ${out.error}`);
    return out.result as T;
  }

  /** Runs commands in one round trip, in order. Not atomic; each command is. */
  async pipeline(cmds: RedisArg[][]): Promise<unknown[]> {
    const out = (await this.post("/pipeline", cmds)) as { result?: unknown; error?: string }[];
    const err = out.find((r) => r.error);
    if (err) throw new Error(`Redis error: ${err.error}`);
    return out.map((r) => r.result);
  }
}
