import { WebhookReceiver } from "livekit-server-sdk";
import { roomIdSchema } from "@/lib/validation";
import { serverEnv } from "@/server/env";
import { guarded, json } from "@/server/http";
import { endRoom } from "@/server/rooms";

export const runtime = "nodejs";

/**
 * LiveKit tells us a room has closed (everyone left, or it timed out), so its state
 * is deleted now rather than when its TTL runs out. The signature is checked with
 * the API secret; anything unsigned or tampered with is rejected.
 */
export function POST(req: Request) {
  return guarded("webhook", async () => {
    const body = await req.text();
    if (body.length > 64 * 1024) return json({ error: "too_large" }, 413);
    const env = serverEnv();
    const receiver = new WebhookReceiver(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
    let event;
    try {
      event = await receiver.receive(body, req.headers.get("authorization") ?? undefined);
    } catch {
      return json({ error: "unauthorized" }, 401);
    }
    const roomId = event.room?.name;
    if (event.event === "room_finished" && roomId && roomIdSchema.safeParse(roomId).success) await endRoom(roomId);
    return json({ ok: true });
  });
}
