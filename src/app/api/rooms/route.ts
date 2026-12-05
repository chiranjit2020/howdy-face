import { createRoomBody } from "@/lib/validation";
import { badRequest, json, readJson, tooMany } from "@/server/http";
import { roomService } from "@/server/livekit";
import { clientKey, limits } from "@/server/rate-limit";
import { createRoom, MAX_PARTICIPANTS, ROOM_MAX_LIFETIME_MS } from "@/server/rooms";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!limits.createRoom.take(clientKey(req))) return tooMany();
  const body = await readJson(req, createRoomBody);
  if (!body) return badRequest();

  const room = createRoom(body.mode);
  try {
    await roomService().createRoom({
      name: room.roomId,
      emptyTimeout: 120,
      departureTimeout: 30,
      maxParticipants: MAX_PARTICIPANTS[body.mode],
    });
  } catch (err) {
    console.error("LiveKit createRoom failed:", (err as Error).message);
    return json({ error: "media_server_unavailable" }, 503);
  }
  return json({ roomId: room.roomId, inviteSecret: room.inviteSecret, hostSecret: room.hostSecret, mode: body.mode, maxLifetimeMs: ROOM_MAX_LIFETIME_MS }, 201);
}
