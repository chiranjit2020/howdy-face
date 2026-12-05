import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const unavailable = () => json({ error: "unavailable" }, 404);
export const tooMany = () => json({ error: "rate_limited" }, 429);
export const badRequest = () => json({ error: "bad_request" }, 400);

/**
 * Rejects cross-origin state changes (CSRF defence) and non-JSON bodies, then
 * validates the body against a schema.
 */
export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T> | null> {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return null;
  if (!req.headers.get("content-type")?.startsWith("application/json")) return null;
  const text = await req.text();
  if (text.length > 4096) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const busy = () => json({ error: "busy" }, 503);

/** Runs a handler; an infrastructure failure (Redis, LiveKit) becomes a generic 503, logged without details. */
export async function guarded(label: string, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    console.error(`${label} failed:`, (err as Error).message);
    return json({ error: "temporarily_unavailable" }, 503);
  }
}
