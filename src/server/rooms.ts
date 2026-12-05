import "server-only";
import type { Role, RoomMode } from "@/lib/validation";
import { hashSecret, newIdentity, newRoomId, newSecret, secretMatches } from "./secrets";
import { store, type EphemeralStore, type RoomRecord } from "./store";

export const ROOM_MAX_LIFETIME_MS = 4 * 60 * 60 * 1000;
export const MAX_PARTICIPANTS: Record<RoomMode, number> = { meeting: 12, broadcast: 100 };

export function createRoom(mode: RoomMode, s: EphemeralStore = store(), now = Date.now()) {
  const roomId = newRoomId();
  const inviteSecret = newSecret();
  const hostSecret = newSecret();
  const record: RoomRecord = {
    roomId,
    mode,
    hostKeyHash: hashSecret(hostSecret),
    inviteHash: hashSecret(inviteSecret),
    createdAt: now,
    expiresAt: now + ROOM_MAX_LIFETIME_MS,
  };
  s.put(record);
  return { roomId, inviteSecret, hostSecret, expiresAt: record.expiresAt };
}

export type JoinDecision =
  | { ok: true; room: RoomRecord; isHost: boolean; identity: string }
  | { ok: false; reason: "ended" | "unavailable" };

/**
 * Decides whether a presented secret admits the caller. Unknown rooms and wrong
 * secrets give the same "unavailable" answer so rooms cannot be enumerated.
 */
export function authorizeJoin(roomId: string, secret: string, s: EphemeralStore = store()): JoinDecision {
  const room = s.get(roomId);
  if (!room) return { ok: false, reason: s.isEnded(roomId) ? "ended" : "unavailable" };
  // Check both hashes regardless of the first result to keep timing uniform.
  const isHost = secretMatches(secret, room.hostKeyHash);
  const isGuest = secretMatches(secret, room.inviteHash);
  if (!isHost && !isGuest) return { ok: false, reason: "unavailable" };
  return { ok: true, room, isHost, identity: newIdentity(isHost ? "host" : "p") };
}

export function authorizeHost(roomId: string, hostSecret: string, s: EphemeralStore = store()): RoomRecord | null {
  const room = s.get(roomId);
  return room && secretMatches(hostSecret, room.hostKeyHash) ? room : null;
}

export function endRoom(roomId: string, s: EphemeralStore = store()) {
  s.delete(roomId);
  s.markEnded(roomId);
}

export type { Role };
