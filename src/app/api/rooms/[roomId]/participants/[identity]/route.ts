import { hostActionBody, identitySchema } from "@/lib/validation";
import { badRequest, guarded, json, unavailable } from "@/server/http";
import { asHost } from "@/server/host";
import { roomService } from "@/server/livekit";

export const runtime = "nodejs";

/**
 * Host removes a participant. Their join token expires within 2 minutes. They could come
 * back with the invite link, so the app offers the host "Reset invite link" and the
 * waiting room right after a removal.
 */
export function DELETE(req: Request, ctx: { params: Promise<{ roomId: string; identity: string }> }) {
  return guarded("remove participant", async () => {
    const { roomId, identity } = await ctx.params;
    if (!identitySchema.safeParse(identity).success) return unavailable();
    return asHost(req, roomId, hostActionBody, async (room) => {
      if (identity.startsWith("host_")) return badRequest();
      try {
        await roomService().removeParticipant(room.roomId, identity);
      } catch {
        return unavailable();
      }
      return json({ ok: true });
    });
  });
}
