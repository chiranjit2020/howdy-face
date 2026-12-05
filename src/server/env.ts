import "server-only";
import { z } from "zod";

const schema = z
  .object({
    LIVEKIT_API_KEY: z.string().min(3),
    LIVEKIT_API_SECRET: z.string().min(32, "LIVEKIT_API_SECRET must be at least 32 characters"),
    // Public signaling URL given to browsers, e.g. wss://project.livekit.cloud. Unset on the LAN,
    // where server.mjs proxies signaling on the page's own origin.
    LIVEKIT_URL: z.url().startsWith("wss://").optional(),
    // Only used when LIVEKIT_URL is unset (LAN): where the server reaches LiveKit's HTTP API.
    LIVEKIT_HTTP_URL: z.url().default("http://127.0.0.1:7880"),
    UPSTASH_REDIS_REST_URL: z.url().startsWith("https://").optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(20).optional(),
    // Key for hashing IP addresses in rate-limit counters, so raw IPs are never stored.
    RATE_LIMIT_HMAC_KEY: z.string().min(32).optional(),
    VERCEL: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    const redis = !!env.UPSTASH_REDIS_REST_URL || !!env.UPSTASH_REDIS_REST_TOKEN;
    if (redis && !(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN))
      ctx.addIssue({ code: "custom", message: "Set both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN" });
    if (redis && !env.RATE_LIMIT_HMAC_KEY)
      ctx.addIssue({ code: "custom", message: "RATE_LIMIT_HMAC_KEY is required when Redis is used" });
    // Serverless runs many instances: in-memory state would make revocation and rate limits wrong.
    if (env.VERCEL && !redis) ctx.addIssue({ code: "custom", message: "Redis is required on Vercel" });
    if (env.VERCEL && !env.LIVEKIT_URL) ctx.addIssue({ code: "custom", message: "LIVEKIT_URL is required on Vercel" });
  });

export type ServerEnv = z.infer<typeof schema> & { livekitHttpUrl: string };

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (!cached) {
    const env = schema.parse(process.env);
    const livekitHttpUrl = env.LIVEKIT_URL ? env.LIVEKIT_URL.replace(/^wss:/, "https:") : env.LIVEKIT_HTTP_URL;
    cached = { ...env, livekitHttpUrl };
  }
  return cached;
}

export const usesRedis = () => !!serverEnv().UPSTASH_REDIS_REST_URL;
