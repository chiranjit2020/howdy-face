import { hostActionBody } from "@/lib/validation";
import { guarded, json } from "@/server/http";
import { asHost } from "@/server/host";
import { rotateInvite } from "@/server/rooms";

export const runtime = "nodejs";

/** Host resets the invite link: the old one stops working; people in the call stay. */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return guarded("reset invite", async () =>
    asHost(req, (await ctx.params).roomId, hostActionBody, async (room) => json({ inviteSecret: await rotateInvite(room) })),
  );
}
