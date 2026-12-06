import { decideRequestBody, requestIdSchema, requestPollBody, roomIdSchema } from "@/lib/validation";
import { badRequest, guarded, json, readJson, tooMany, unavailable } from "@/server/http";
import { asHost } from "@/server/host";
import { admit } from "@/server/join";
import { clientKey, limits } from "@/server/rate-limit";
import { cancelJoinRequest, decideJoinRequest, pollJoinRequest } from "@/server/rooms";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ roomId: string; requestId: string }> };

async function guest(req: Request, ctx: Ctx) {
  if (!(await limits().requestPoll.take(clientKey(req)))) return { ok: false as const, error: tooMany() };
  const { roomId, requestId } = await ctx.params;
  if (!roomIdSchema.safeParse(roomId).success || !requestIdSchema.safeParse(requestId).success) return { ok: false as const, error: unavailable() };
  const body = await readJson(req, requestPollBody);
  if (!body) return { ok: false as const, error: badRequest() };
  return { ok: true as const, roomId, requestId, secret: body.requestSecret };
}

/** The waiting guest checks in: still waiting, let in (with a token), declined, or expired. */
export function POST(req: Request, ctx: Ctx) {
  return guarded("poll request", async () => {
    const g = await guest(req, ctx);
    if (!g.ok) return g.error;
    const r = await pollJoinRequest(g.roomId, g.requestId, g.secret);
    if (r.state === "admitted") return admit(r.room, r.identity, false);
    if (r.state === "ended") return json({ error: "ended" }, 410);
    return json({ state: r.state });
  });
}

/** The waiting guest gives up. */
export function DELETE(req: Request, ctx: Ctx) {
  return guarded("cancel request", async () => {
    const g = await guest(req, ctx);
    if (!g.ok) return g.error;
    await cancelJoinRequest(g.roomId, g.requestId, g.secret);
    return json({ ok: true });
  });
}

/** The host lets the guest in or declines. */
export function PATCH(req: Request, ctx: Ctx) {
  return guarded("decide request", async () => {
    const { roomId, requestId } = await ctx.params;
    if (!requestIdSchema.safeParse(requestId).success) return unavailable();
    return asHost(req, roomId, decideRequestBody, async (room, body) =>
      (await decideJoinRequest(room.roomId, requestId, body.admit)) ? json({ ok: true }) : json({ error: "gone" }, 410),
    );
  });
}
