import { hostActionBody, identitySchema, roomIdSchema } from "@/lib/validation";
import { badRequest, json, readJson, tooMany, unavailable } from "@/server/http";
import { roomService } from "@/server/livekit";
import { clientKey, limits } from "@/server/rate-limit";
import { authorizeHost } from "@/server/rooms";

export const runtime = "nodejs";

/** Host removes a participant. They can rejoin with the invite unless it is rotated (not in the prototype). */
export async function DELETE(req: Request, ctx: { params: Promise<{ roomId: string; identity: string }> }) {
  if (!limits.hostAction.take(clientKey(req))) return tooMany();
  const { roomId, identity } = await ctx.params;
  if (!roomIdSchema.safeParse(roomId).success || !identitySchema.safeParse(identity).success) return unavailable();
  const body = await readJson(req, hostActionBody);
  if (!body) return badRequest();
  if (!authorizeHost(roomId, body.hostSecret)) return unavailable();
  if (identity.startsWith("host_")) return badRequest();

  try {
    await roomService().removeParticipant(roomId, identity);
  } catch {
    return unavailable();
  }
  return json({ ok: true });
}
