import { WebhookReceiver } from "livekit-server-sdk";
import { roomIdSchema } from "@/lib/validation";
import { serverEnv } from "@/server/env";
import { guarded, json } from "@/server/http";
import { roomService } from "@/server/livekit";
import { endRoom } from "@/server/rooms";
import { store } from "@/server/store";

export const runtime = "nodejs";

/**
 * LiveKit tells us a room has closed (everyone left, or it timed out), so its state
 * is deleted now rather than when its TTL runs out. The signature is checked with
 * the API secret; anything unsigned or tampered with is rejected.
 *
 * It also tells us when a room starts. LiveKit recreates a deleted room for anyone who
 * reconnects with a token that has not expired yet, so a room we already ended is deleted again.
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
    if (!roomId || !roomIdSchema.safeParse(roomId).success) return json({ ok: true });
    if (event.event === "room_finished") await endRoom(roomId);
    else if (event.event === "room_started" && (await store().isEnded(roomId))) await roomService().deleteRoom(roomId);
    return json({ ok: true });
  });
}
