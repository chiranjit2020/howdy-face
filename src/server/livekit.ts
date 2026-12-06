import "server-only";
import { AccessToken, DataPacket_Kind, RoomServiceClient, TrackSource, type VideoGrant } from "livekit-server-sdk";
import { DATA_TOPIC } from "@/lib/room-data";
import type { Role, RoomMode } from "@/lib/validation";
import { serverEnv } from "./env";

// Only needs to cover the join itself: LiveKit sends connected clients refreshed tokens.
// Kept short because LiveKit cannot revoke a token: a removed participant could otherwise
// reconnect with theirs until it expires (THREAT_MODEL.md E2).
export const TOKEN_TTL_SECONDS = 120;

let client: RoomServiceClient | undefined;
export function roomService() {
  const env = serverEnv();
  client ??= new RoomServiceClient(env.livekitHttpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  return client;
}

/** Grants are derived from the server-assigned role only. Nobody gets roomAdmin. */
export function grantFor(roomId: string, role: Role): VideoGrant {
  const base: VideoGrant = { room: roomId, roomJoin: true, canSubscribe: true, canUpdateOwnMetadata: false };
  if (role === "viewer") return { ...base, canPublish: false, canPublishData: false };
  return {
    ...base,
    canPublish: true,
    canPublishData: true,
    canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
  };
}

/** Signaling URL for browsers; undefined on the LAN, where it is the page's own origin. */
export const publicLiveKitUrl = () => serverEnv().LIVEKIT_URL;

/** For pages: known up front so the join page can warm up the connection (DNS, TLS) while the person types their name. */
export function livekitUrlOrNull(): string | null {
  try {
    return publicLiveKitUrl() ?? null;
  } catch {
    return null; // misconfigured server: the join request reports it
  }
}


/**
 * Nudges the host's app to fetch the waiting list. Carries no names: the list itself comes
 * from our API, so guests' names never pass through LiveKit.
 */
export async function notifyHosts(roomId: string) {
  const hosts = (await roomService().listParticipants(roomId)).map((p) => p.identity).filter((id) => id.startsWith("host_"));
  if (!hosts.length) return;
  const data = new TextEncoder().encode(JSON.stringify({ t: "requests" }));
  await roomService().sendData(roomId, data, DataPacket_Kind.RELIABLE, { destinationIdentities: hosts, topic: DATA_TOPIC });
}

export function roleFor(isHost: boolean, mode: RoomMode): Role {
  if (isHost) return "host";
  return mode === "broadcast" ? "viewer" : "participant";
}

/**
 * No display name goes into the token (D10): LiveKit Cloud never learns who is in a call.
 * People's apps tell each other their names inside the room (src/components/room/names.ts).
 */
export async function mintToken(opts: { roomId: string; identity: string; role: Role }) {
  const env = serverEnv();
  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: opts.identity,
    ttl: TOKEN_TTL_SECONDS,
    // Set by the server, read by clients to show host badges. Clients cannot change it.
    metadata: JSON.stringify({ role: opts.role }),
  });
  at.addGrant(grantFor(opts.roomId, opts.role));
  return at.toJwt();
}
