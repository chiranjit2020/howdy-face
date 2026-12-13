import { emptyBody, roomIdSchema } from "@/lib/validation";
import { badRequest, guarded, json, readJson, tooMany, unavailable } from "@/server/http";
import { roomService } from "@/server/livekit";
import { clientKey, limits } from "@/server/rate-limit";
import { checkHostAbsence, endRoom } from "@/server/rooms";

export const runtime = "nodejs";

/**
 * Is this call still on? Asked by a broadcast viewer's app when the host has gone, and by any
 * app after a reconnect. The caller's word decides nothing: the server asks LiveKit who is in
 * the room and keeps its own clock (D7).
 */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return guarded("host check", async () => {
    if (!(await limits().hostCheck.take(clientKey(req)))) return tooMany();
    const { roomId } = await ctx.params;
    if (!roomIdSchema.safeParse(roomId).success) return unavailable();
    if (!(await readJson(req, emptyBody))) return badRequest();
    const people = await roomService().listParticipants(roomId).catch(() => null);
    if (!people) return unavailable();
    const verdict = await checkHostAbsence(roomId, people.some((p) => p.identity.startsWith("host_")));
    if (verdict === "end") await endRoom(roomId);
    // "ended": LiveKit still has a room we closed, recreated by someone reconnecting to it.
    if (verdict === "end" || verdict === "ended") {
      await roomService().deleteRoom(roomId).catch((err: Error) => console.error("LiveKit deleteRoom failed:", err.message));
    }
    return json({ state: verdict === "end" ? "ended" : verdict });
  });
}
