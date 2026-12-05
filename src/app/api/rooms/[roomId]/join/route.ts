import { joinRoomBody, roomIdSchema } from "@/lib/validation";
import { badRequest, guarded, json, readJson, tooMany, unavailable } from "@/server/http";
import { mintToken, publicLiveKitUrl, roleFor, roomService } from "@/server/livekit";
import { clientKey, limits } from "@/server/rate-limit";
import { authorizeJoin, MAX_PARTICIPANTS } from "@/server/rooms";

export const runtime = "nodejs";

export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return guarded("join", async () => {
    const l = limits();
    const who = clientKey(req);
    if ((await l.joinFailed.blocked(who)) || !(await l.join.take(who))) return tooMany();
    const { roomId } = await ctx.params;
    if (!roomIdSchema.safeParse(roomId).success) return unavailable();
    const body = await readJson(req, joinRoomBody);
    if (!body) return badRequest();

    const decision = await authorizeJoin(roomId, body.secret);
    if (!decision.ok) {
      if (decision.reason === "ended") return json({ error: "ended" }, 410);
      await l.joinFailed.take(who);
      return unavailable();
    }

    const role = roleFor(decision.isHost, decision.room.mode);
    if (!decision.isHost) {
      // LiveKit enforces maxParticipants on its room too; this gives a clearer error.
      const current = await roomService().listParticipants(roomId).catch(() => []);
      if (current.length >= MAX_PARTICIPANTS[decision.room.mode]) return json({ error: "room_full" }, 409);
    }

    const token = await mintToken({ roomId, identity: decision.identity, name: body.displayName, role });
    return json({ token, url: publicLiveKitUrl() ?? null, role, identity: decision.identity, mode: decision.room.mode });
  });
}
