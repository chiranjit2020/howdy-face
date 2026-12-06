import { hostActionBody, roomSettingsBody } from "@/lib/validation";
import { guarded, json } from "@/server/http";
import { asHost } from "@/server/host";
import { roomService } from "@/server/livekit";
import { endRoom, setAskToJoin } from "@/server/rooms";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ roomId: string }> };

/** Host ends the room for everyone. */
export function DELETE(req: Request, ctx: Ctx) {
  return guarded("end room", async () =>
    asHost(req, (await ctx.params).roomId, hostActionBody, async (room) => {
      await endRoom(room.roomId);
      // Disconnects everyone; LiveKit reports ROOM_DELETED to each client.
      await roomService().deleteRoom(room.roomId).catch((err: Error) => console.error("LiveKit deleteRoom failed:", err.message));
      return json({ ok: true });
    }),
  );
}

/** Host turns the waiting room on or off. */
export function PATCH(req: Request, ctx: Ctx) {
  return guarded("room settings", async () =>
    asHost(req, (await ctx.params).roomId, roomSettingsBody, async (room, body) => {
      await setAskToJoin(room, body.askToJoin);
      return json({ askToJoin: body.askToJoin });
    }),
  );
}
