import "server-only";
import { AccessToken, RoomServiceClient, TrackSource, type VideoGrant } from "livekit-server-sdk";
import type { Role, RoomMode } from "@/lib/validation";
import { serverEnv } from "./env";

const TOKEN_TTL = "10m"; // only needs to cover the join; LiveKit refreshes it while connected

let client: RoomServiceClient | undefined;
export function roomService() {
  const env = serverEnv();
  client ??= new RoomServiceClient(env.LIVEKIT_HTTP_URL, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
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

export function roleFor(isHost: boolean, mode: RoomMode): Role {
  if (isHost) return "host";
  return mode === "broadcast" ? "viewer" : "participant";
}

export async function mintToken(opts: { roomId: string; identity: string; name: string; role: Role }) {
  const env = serverEnv();
  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: opts.identity,
    name: opts.name,
    ttl: TOKEN_TTL,
    // Set by the server, read by clients to show host badges. Clients cannot change it.
    metadata: JSON.stringify({ role: opts.role }),
  });
  at.addGrant(grantFor(opts.roomId, opts.role));
  return at.toJwt();
}
