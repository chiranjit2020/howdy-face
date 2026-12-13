import { createRoomBody } from "@/lib/validation";
import { badRequest, busy, guarded, json, readJson, tooMany } from "@/server/http";
import { roomService } from "@/server/livekit";
import { clientKey, limits } from "@/server/rate-limit";
import { createRoom, endRoom, MAX_LIVE_ROOMS, MAX_PARTICIPANTS, overdueRooms, ROOM_MAX_LIFETIME_MS } from "@/server/rooms";

export const runtime = "nodejs";

export function POST(req: Request) {
  return guarded("create room", async () => {
    const l = limits();
    if (!(await l.createRoom.take(clientKey(req)))) return tooMany();
    const body = await readJson(req, createRoomBody);
    if (!body) return badRequest();
    if (!(await l.createRoomGlobal.take("all"))) return busy();
    const live = await roomService().listRooms();
    const overdue = overdueRooms(live);
    await Promise.all(
      overdue.map(async (name) => {
        await endRoom(name);
        await roomService().deleteRoom(name);
      }),
    ).catch((err: Error) => console.error("closing overdue rooms failed:", err.message));
    if (live.length - overdue.length >= MAX_LIVE_ROOMS) return busy();

    const room = await createRoom(body.mode);
    await roomService().createRoom({
      name: room.roomId,
      // Wait up to 10 min for the first person; close 2 min after the last one leaves.
      emptyTimeout: 600,
      departureTimeout: 120,
      maxParticipants: MAX_PARTICIPANTS[body.mode],
    });
    return json(
      { roomId: room.roomId, inviteSecret: room.inviteSecret, hostSecret: room.hostSecret, mode: body.mode, maxLifetimeMs: ROOM_MAX_LIFETIME_MS },
      201,
    );
  });
}
