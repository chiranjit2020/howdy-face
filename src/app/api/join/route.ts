import { joinByCodeBody } from "@/lib/validation";
import { badRequest, guarded, readJson } from "@/server/http";
import { finishJoin, joinRateLimit } from "@/server/join";
import { authorizeCode } from "@/server/rooms";

export const runtime = "nodejs";

/** Join with a short invite code alone (face.chiranjitkarmakar.com/kmtp-wqrs-bhdz). */
export function POST(req: Request) {
  return guarded("join by code", async () => {
    const limited = await joinRateLimit(req);
    if (limited) return limited;
    const body = await readJson(req, joinByCodeBody);
    if (!body) return badRequest();
    return finishJoin(req, await authorizeCode(body.code), body.displayName);
  });
}
