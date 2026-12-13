import "server-only";
import { json, tooMany, unavailable } from "./http";
import { mintToken, notifyHosts, publicLiveKitUrl, roleFor, roomService } from "./livekit";
import { clientKey, limits } from "./rate-limit";
import { createJoinRequest, markHostPresent, MAX_PARTICIPANTS, type JoinDecision } from "./rooms";
import type { RoomRecord } from "./store";

/** Shared by both join routes. Call first: returns a 429 response, or null to go on. */
export async function joinRateLimit(req: Request): Promise<Response | null> {
  const l = limits();
  const who = clientKey(req);
  return (await l.joinFailed.blocked(who)) || !(await l.join.take(who)) ? tooMany() : null;
}

/**
 * Turns a join decision into the response. Every refused secret or code counts toward the
 * lockout. With the waiting room on, a guest gets a request to wait on instead of a token.
 */
export async function finishJoin(req: Request, decision: JoinDecision, displayName: string): Promise<Response> {
  if (!decision.ok) {
    if (decision.reason === "ended") return json({ error: "ended" }, 410);
    await limits().joinFailed.take(clientKey(req));
    return unavailable();
  }
  const { room } = decision;
  if (decision.isHost) await markHostPresent(room);
  else if (room.askToJoin) {
    const { requestId, requestSecret } = await createJoinRequest(room, displayName);
    await notifyHosts(room.roomId).catch((err: Error) => console.error("notify host failed:", err.message));
    return json({ waiting: true, roomId: room.roomId, mode: room.mode, requestId, requestSecret, e2ee: room.e2ee === true }, 202);
  }
  return admit(room, decision.identity, decision.isHost);
}

/** Mints the join token, after a last check that the room has space. */
export async function admit(room: RoomRecord, identity: string, isHost: boolean): Promise<Response> {
  const role = roleFor(isHost, room.mode);
  if (!isHost) {
    // LiveKit enforces maxParticipants on its room too; this gives a clearer error.
    const current = await roomService().listParticipants(room.roomId).catch(() => []);
    if (current.length >= MAX_PARTICIPANTS[room.mode]) return json({ error: "room_full" }, 409);
  }
  const token = await mintToken({ roomId: room.roomId, identity, role });
  return json({ token, url: publicLiveKitUrl() ?? null, role, identity, mode: room.mode, roomId: room.roomId, e2ee: room.e2ee === true, msLeft: Math.max(0, room.expiresAt - Date.now()) });
}
