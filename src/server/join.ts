import "server-only";
import { json, tooMany, unavailable } from "./http";
import { mintToken, publicLiveKitUrl, roleFor, roomService } from "./livekit";
import { clientKey, limits } from "./rate-limit";
import { MAX_PARTICIPANTS, type JoinDecision } from "./rooms";

/** Shared by both join routes. Call first: returns a 429 response, or null to go on. */
export async function joinRateLimit(req: Request): Promise<Response | null> {
  const l = limits();
  const who = clientKey(req);
  return (await l.joinFailed.blocked(who)) || !(await l.join.take(who)) ? tooMany() : null;
}

/** Turns a join decision into the response. Every refused secret or code counts toward the lockout. */
export async function finishJoin(req: Request, decision: JoinDecision, displayName: string): Promise<Response> {
  if (!decision.ok) {
    if (decision.reason === "ended") return json({ error: "ended" }, 410);
    await limits().joinFailed.take(clientKey(req));
    return unavailable();
  }
  const { room } = decision;
  const role = roleFor(decision.isHost, room.mode);
  if (!decision.isHost) {
    // LiveKit enforces maxParticipants on its room too; this gives a clearer error.
    const current = await roomService().listParticipants(room.roomId).catch(() => []);
    if (current.length >= MAX_PARTICIPANTS[room.mode]) return json({ error: "room_full" }, 409);
  }
  const token = await mintToken({ roomId: room.roomId, identity: decision.identity, name: displayName, role });
  return json({ token, url: publicLiveKitUrl() ?? null, role, identity: decision.identity, mode: room.mode, roomId: room.roomId });
}
