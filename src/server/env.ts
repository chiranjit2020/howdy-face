import "server-only";
import { z } from "zod";

const schema = z.object({
  LIVEKIT_API_KEY: z.string().min(3),
  LIVEKIT_API_SECRET: z.string().min(32, "LIVEKIT_API_SECRET must be at least 32 characters"),
  LIVEKIT_HTTP_URL: z.url().default("http://127.0.0.1:7880"),
});

let cached: z.infer<typeof schema> | undefined;

export function serverEnv() {
  cached ??= schema.parse(process.env);
  return cached;
}
