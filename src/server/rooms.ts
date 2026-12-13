import "server-only";
import type { Role, RoomMode } from "@/lib/validation";
import { hashSecret, newIdentity, newInviteCode, newRoomId, newSecret, secretMatches } from "./secrets";
import { store, type EphemeralStore, type JoinRequest, type RoomRecord } from "./store";

export const ROOM_MAX_LIFETIME_MS = 4 * 60 * 60 * 1000;
export const MAX_PARTICIPANTS: Record<RoomMode, number> = { meeting: 12, broadcast: 100 };
/** Rooms open at once across the whole service: protects the free LiveKit quota. */
export const MAX_LIVE_ROOMS = 50;

/** A waiting guest checks in every 2 s; their request lapses this long after the last check-in. */
export const REQUEST_TTL_MS = 30_000;
/** Nobody waits forever: after this the request expires and the guest is told so. */
export const REQUEST_MAX_WAIT_MS = 10 * 60 * 1000;
/** An answer (admit or decline) waits this long for the guest to collect it. */
const DECIDED_TTL_MS = 60_000;
/** A broadcast ends when its host has been gone this long (D7). Meetings carry on. */
export const HOST_GRACE_MS = 2 * 60 * 1000;

export async function createRoom(mode: RoomMode, s: EphemeralStore = store(), now = Date.now()) {
  const roomId = newRoomId();
  const hostSecret = newSecret();
  // The invite is a short code that also works as the link. Claim it first; a clash
  // (about 1 in 10^16 per live room) just draws another.
  let inviteSecret = newInviteCode(mode);
  while (!(await s.putCode(hashSecret(inviteSecret), roomId, now + ROOM_MAX_LIFETIME_MS))) inviteSecret = newInviteCode(mode);
  const record: RoomRecord = {
    roomId,
    mode,
    hostKeyHash: hashSecret(hostSecret),
    inviteHash: hashSecret(inviteSecret),
    createdAt: now,
    expiresAt: now + ROOM_MAX_LIFETIME_MS,
    e2ee: true,
  };
  await s.put(record);
  return { roomId, inviteSecret, hostSecret, expiresAt: record.expiresAt };
}

export type JoinDecision =
  | { ok: true; room: RoomRecord; isHost: boolean; identity: string }
  | { ok: false; reason: "ended" | "unavailable" };

/**
 * Decides whether a presented secret admits the caller. Unknown rooms and wrong
 * secrets give the same "unavailable" answer so rooms cannot be enumerated.
 */
export async function authorizeJoin(roomId: string, secret: string, s: EphemeralStore = store()): Promise<JoinDecision> {
  const room = await s.get(roomId);
  if (!room) return { ok: false, reason: (await s.isEnded(roomId)) ? "ended" : "unavailable" };
  // Check both hashes regardless of the first result to keep timing uniform.
  const isHost = secretMatches(secret, room.hostKeyHash);
  const isGuest = secretMatches(secret, room.inviteHash);
  if (!isHost && !isGuest) return { ok: false, reason: "unavailable" };
  return { ok: true, room, isHost, identity: newIdentity(isHost ? "host" : "p") };
}

/**
 * Joins by short code alone (the /kmtp-wqrs-bhdz links). An unknown code gives the same
 * "unavailable" as a wrong secret, so codes cannot be probed.
 */
export async function authorizeCode(code: string, s: EphemeralStore = store()): Promise<JoinDecision> {
  const roomId = await s.roomIdForCode(hashSecret(code));
  if (!roomId) return { ok: false, reason: "unavailable" };
  const decision = await authorizeJoin(roomId, code, s);
  // A code never admits a host, even in theory.
  return decision.ok && decision.isHost ? { ok: false, reason: "unavailable" } : decision;
}

export async function authorizeHost(roomId: string, hostSecret: string, s: EphemeralStore = store()): Promise<RoomRecord | null> {
  const room = await s.get(roomId);
  return room && secretMatches(hostSecret, room.hostKeyHash) ? room : null;
}

/** The host turns the waiting room on or off. */
export async function setAskToJoin(room: RoomRecord, on: boolean, s: EphemeralStore = store()) {
  await s.put({ ...room, askToJoin: on });
}

/**
 * The host replaces the invite: the old link stops working at once; people already in
 * the call stay. Returns the new code.
 */
export async function rotateInvite(room: RoomRecord, s: EphemeralStore = store()): Promise<string> {
  let code = newInviteCode(room.mode);
  while (!(await s.putCode(hashSecret(code), room.roomId, room.expiresAt))) code = newInviteCode(room.mode);
  await s.put({ ...room, inviteHash: hashSecret(code) });
  await s.deleteCode(room.inviteHash);
  return code;
}

/** Remembers that the host has arrived, and that they are back if they had left. */
export async function markHostPresent(room: RoomRecord, s: EphemeralStore = store(), now = Date.now()) {
  if (!room.hostJoinedAt) await s.put({ ...room, hostJoinedAt: now });
  await s.setHostGone(room.roomId, null);
}

/** A guest asks to join a room with the waiting room on. */
export async function createJoinRequest(room: RoomRecord, name: string, s: EphemeralStore = store(), now = Date.now()) {
  const requestId = newRoomId();
  const requestSecret = newSecret();
  const req: JoinRequest = { requestId, secretHash: hashSecret(requestSecret), name, createdAt: now, status: "waiting" };
  await s.putRequest(room.roomId, req, REQUEST_TTL_MS);
  return { requestId, requestSecret };
}

export type RequestState =
  | { state: "waiting" }
  | { state: "admitted"; room: RoomRecord; identity: string }
  | { state: "rejected" }
  | { state: "expired" }
  | { state: "ended" };

/**
 * The waiting guest checks in. A wrong secret looks exactly like an expired request, so
 * request ids cannot be probed. Each check-in keeps the request alive.
 */
export async function pollJoinRequest(
  roomId: string,
  requestId: string,
  secret: string,
  s: EphemeralStore = store(),
  now = Date.now(),
): Promise<RequestState> {
  const room = await s.get(roomId);
  if (!room) return { state: (await s.isEnded(roomId)) ? "ended" : "expired" };
  const req = await s.getRequest(roomId, requestId);
  if (!req || !secretMatches(secret, req.secretHash)) return { state: "expired" };
  if (req.status === "admitted") {
    await s.deleteRequest(roomId, requestId);
    return { state: "admitted", room, identity: newIdentity("p") };
  }
  if (req.status === "rejected") {
    await s.deleteRequest(roomId, requestId);
    return { state: "rejected" };
  }
  if (now - req.createdAt >= REQUEST_MAX_WAIT_MS) {
    await s.deleteRequest(roomId, requestId);
    return { state: "expired" };
  }
  await s.putRequest(roomId, req, REQUEST_TTL_MS);
  return { state: "waiting" };
}

/** The guest gives up waiting. */
export async function cancelJoinRequest(roomId: string, requestId: string, secret: string, s: EphemeralStore = store()) {
  const req = await s.getRequest(roomId, requestId);
  if (req && secretMatches(secret, req.secretHash)) await s.deleteRequest(roomId, requestId);
}

/** Requests the host should see: still waiting, oldest first. */
export async function waitingRequests(roomId: string, s: EphemeralStore = store()) {
  return (await s.listRequests(roomId)).filter((r) => r.status === "waiting");
}

/** The host lets a guest in or declines. False if the request is gone or already answered. */
export async function decideJoinRequest(roomId: string, requestId: string, admit: boolean, s: EphemeralStore = store()) {
  const req = await s.getRequest(roomId, requestId);
  if (!req || req.status !== "waiting") return false;
  await s.putRequest(roomId, { ...req, status: admit ? "admitted" : "rejected" }, DECIDED_TTL_MS);
  return true;
}

/**
 * D7, decided on the server's own facts (never the caller's word): a broadcast whose host
 * had arrived and has been absent for HOST_GRACE_MS ends. The clock starts the first
 * time anyone finds the host missing, so it works even if a LiveKit webhook is lost.
 */
export async function checkHostAbsence(
  roomId: string,
  hostPresent: boolean,
  s: EphemeralStore = store(),
  now = Date.now(),
): Promise<"ok" | "waiting" | "end" | "ended"> {
  const room = await s.get(roomId);
  if (!room) return "ended";
  if (room.mode !== "broadcast" || !room.hostJoinedAt) return "ok";
  if (hostPresent) {
    await s.setHostGone(roomId, null);
    return "ok";
  }
  const since = await s.hostGoneSince(roomId);
  if (since === undefined) {
    await s.setHostGone(roomId, now);
    return "waiting";
  }
  return now - since >= HOST_GRACE_MS ? "end" : "waiting";
}

/**
 * Rooms on LiveKit that have outlived ROOM_MAX_LIFETIME_MS. People's apps ask for the end when
 * time is up (RoomFlow.tsx); this catches a room where none did. `creationTime` is in seconds.
 */
export function overdueRooms(live: { name: string; creationTime: bigint }[], now = Date.now()): string[] {
  return live.filter((r) => Number(r.creationTime) > 0 && now - Number(r.creationTime) * 1000 > ROOM_MAX_LIFETIME_MS).map((r) => r.name);
}

export async function endRoom(roomId: string, s: EphemeralStore = store()) {
  await s.end(roomId);
}

export type { Role };
