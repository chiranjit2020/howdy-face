import { hostActionBody } from "@/lib/validation";
import { guarded, json } from "@/server/http";
import { asHost } from "@/server/host";
import { waitingRequests } from "@/server/rooms";

export const runtime = "nodejs";

/** The host's waiting list: names and how long each has waited. Never the guests' secrets. */
export function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  return guarded("list requests", async () =>
    asHost(req, (await ctx.params).roomId, hostActionBody, async (room) => {
      const now = Date.now();
      const requests = (await waitingRequests(room.roomId)).map((r) => ({ requestId: r.requestId, name: r.name, waitedMs: now - r.createdAt }));
      return json({ askToJoin: !!room.askToJoin, requests });
    }),
  );
}
