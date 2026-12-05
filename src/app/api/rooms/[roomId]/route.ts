import { hostActionBody, roomIdSchema } from "@/lib/validation";
import { badRequest, guarded, json, readJson, tooMany, unavailable } from "@/server/http";
import { roomService } from "@/server/livekit";
import { clientKey, limits } from "@/server/rate-limit";
import { authorizeHost, endRoom } from "@/server/rooms";

export const runtime = "nodejs";

/** Host ends the room for everyone. */
export function DELETE(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return guarded("end room", async () => {
    if (!(await limits().hostAction.take(clientKey(req)))) return tooMany();
    const { roomId } = await ctx.params;
    if (!roomIdSchema.safeParse(roomId).success) return unavailable();
    const body = await readJson(req, hostActionBody);
    if (!body) return badRequest();
    if (!(await authorizeHost(roomId, body.hostSecret))) return unavailable();

    await endRoom(roomId);
    // Disconnects everyone; LiveKit reports ROOM_DELETED to each client.
    await roomService().deleteRoom(roomId).catch((err: Error) => console.error("LiveKit deleteRoom failed:", err.message));
    return json({ ok: true });
  });
}
