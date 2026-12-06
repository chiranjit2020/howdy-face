import { joinRoomBody, roomIdSchema } from "@/lib/validation";
import { badRequest, guarded, readJson, unavailable } from "@/server/http";
import { finishJoin, joinRateLimit } from "@/server/join";
import { authorizeJoin } from "@/server/rooms";

export const runtime = "nodejs";

/** Join with the room id and a secret: the host's link, and invite links made before short codes. */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return guarded("join", async () => {
    const limited = await joinRateLimit(req);
    if (limited) return limited;
    const { roomId } = await ctx.params;
    if (!roomIdSchema.safeParse(roomId).success) return unavailable();
    const body = await readJson(req, joinRoomBody);
    if (!body) return badRequest();
    return finishJoin(req, await authorizeJoin(roomId, body.secret), body.displayName);
  });
}
