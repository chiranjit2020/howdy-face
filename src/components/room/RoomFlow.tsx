"use client";

import { useEffect, useState } from "react";
import { DisconnectReason, Room } from "livekit-client";
import { Button } from "@/components/ui/Button";
import { usePreviewMedia } from "@/features/media-devices/usePreviewMedia";
import { inviteUrl, parseFragment } from "@/lib/fragment";
import { modeFromCode } from "@/lib/invite-code";
import type { Role, RoomMode } from "@/lib/validation";
import { CallView } from "./CallView";
import { PreJoin, type JoinChoice } from "./PreJoin";
import { roomOptions } from "./roomOptions";
import { StatusScreen } from "./StatusScreen";
import { TopBar } from "./Brand";

type Stage =
  | { kind: "loading" }
  | { kind: "invalid" }
  | { kind: "insecure" }
  | { kind: "prejoin" }
  | { kind: "call"; token: string; serverUrl: string; role: Role; mode: RoomMode; choice: JoinChoice }
  | { kind: "left" }
  | { kind: "removed" }
  | { kind: "ended" }
  | { kind: "failed"; message: string };

interface Secrets {
  invite?: string;
  host?: string;
  mode?: RoomMode;
}

const hostKey = (roomId: string) => `howdy:host:${roomId}`;

/**
 * One call visit. Opened either by room id (/r/{roomId}#…: the host, and links made before
 * short codes) or by short code (/kmtp-wqrs-bhdz: guests). With a code the room id is
 * learned from the join answer.
 */
export function RoomFlow({ roomId: knownRoomId, code, livekitUrl }: { roomId?: string; code?: string; livekitUrl: string | null }) {
  const [stage, setStage] = useState<Stage>({ kind: "loading" });
  const [roomId, setRoomId] = useState(knownRoomId ?? "");
  const [secrets, setSecrets] = useState<Secrets>({});
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  // One Room for the whole visit: it is warmed up on the join page and reused for every (re)join.
  const [room] = useState(() => new Room(roomOptions));

  const willPublish = !!secrets.host || secrets.mode !== "broadcast";
  // The camera and microphone opened on the join page are handed straight into the call (no second
  // permission prompt, no black flash); they are released when the person leaves the call.
  const media = usePreviewMedia((stage.kind === "prejoin" || stage.kind === "call") && willPublish);

  // Read secrets from the fragment once. The host secret moves to sessionStorage
  // and is removed from the address bar, so the address bar never shows it.
  // Runs once per link. It reads the id from the link (never the one learned on joining),
  // so joining doesn't re-run it.
  useEffect(() => {
    if (code) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only state
      setSecrets({ invite: code, mode: modeFromCode(code) });
      setStage(window.isSecureContext ? { kind: "prejoin" } : { kind: "insecure" });
      return;
    }
    if (!knownRoomId) return;
    const frag = parseFragment(window.location.hash);
    let host = frag.host;
    if (host) sessionStorage.setItem(hostKey(knownRoomId), host);
    else host = sessionStorage.getItem(hostKey(knownRoomId)) ?? undefined;
    if (frag.host && frag.invite) {
      const clean = `#i=${frag.invite}&m=${frag.mode === "broadcast" ? "b" : "m"}`;
      history.replaceState(null, "", window.location.pathname + clean);
    }
    setSecrets({ invite: frag.invite, host, mode: frag.mode });
    if (!window.isSecureContext) setStage({ kind: "insecure" });
    else if (!frag.invite && !host) setStage({ kind: "invalid" });
    else setStage({ kind: "prejoin" });
  }, [knownRoomId, code]);

  // Warm the connection (DNS, TLS) while the person is still on the join page.
  const serverUrl = livekitUrl ?? (typeof window === "undefined" ? "" : `wss://${window.location.host}`);
  useEffect(() => {
    if (stage.kind === "prejoin" && serverUrl) void room.prepareConnection(serverUrl);
  }, [stage.kind, serverUrl, room]);

  useEffect(() => () => void room.disconnect(), [room]);

  async function join(choice: JoinChoice) {
    const secret = secrets.host ?? secrets.invite;
    if (!secret) return;
    setJoining(true);
    setJoinError(null);
    try {
      const res = await fetch(code ? "/api/join" : `/api/rooms/${roomId}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(code ? { code, displayName: choice.displayName } : { secret, displayName: choice.displayName }),
      });
      if (res.status === 410) return setStage({ kind: "ended" });
      if (res.status === 404) return setStage({ kind: "invalid" });
      if (res.status === 409) throw new Error("This call is full");
      if (res.status === 429) throw new Error("Too many attempts. Wait a few minutes and try again");
      if (res.status === 503) throw new Error("HowdyFace is having trouble right now. Try again in a moment");
      if (!res.ok) throw new Error("Couldn't join. Check your name and try again");
      const data = (await res.json()) as { token: string; url: string | null; role: Role; mode: RoomMode; roomId: string };
      setRoomId(data.roomId);
      // On the LAN the server proxies signaling on this origin; online it is LiveKit Cloud.
      const url = data.url ?? `wss://${window.location.host}`;
      setStage({ kind: "call", token: data.token, serverUrl: url, role: data.role, mode: data.mode, choice });
    } catch (e) {
      setJoinError((e as Error).message);
    } finally {
      setJoining(false);
    }
  }

  function onDisconnected(reason?: DisconnectReason) {
    if (reason === DisconnectReason.ROOM_DELETED) {
      sessionStorage.removeItem(hostKey(roomId));
      setStage({ kind: "ended" });
    } else if (reason === DisconnectReason.PARTICIPANT_REMOVED) setStage({ kind: "removed" });
    else if (reason === DisconnectReason.CLIENT_INITIATED) setStage({ kind: "left" });
    else setStage({ kind: "failed", message: "The connection to the call was lost" });
  }

  switch (stage.kind) {
    case "loading":
      return (
        <div className="app-shell bg-page">
          <TopBar />
        </div>
      );
    case "insecure":
      return (
        <StatusScreen
          title="Secure connection needed"
          message="Browsers only allow camera and microphone on https pages. Open this link with https://"
        />
      );
    case "invalid":
      return <StatusScreen title="Link not valid" message="This link is incomplete, or the call it belonged to is over" />;
    case "prejoin":
      return (
        <PreJoin isHost={!!secrets.host} willPublish={willPublish} media={media} busy={joining} error={joinError} onJoin={join} />
      );
    case "call":
      return (
        <CallView
          room={room}
          roomId={roomId}
          inviteUrl={inviteUrl(window.location.origin, roomId, secrets.invite ?? "", stage.mode)}
          token={stage.token}
          serverUrl={stage.serverUrl}
          role={stage.role}
          mode={stage.mode}
          choice={stage.choice}
          hostSecret={stage.role === "host" ? secrets.host : undefined}
          onDisconnected={onDisconnected}
        />
      );
    case "left":
      return (
        <StatusScreen
          title="You left the call"
          message="The call carries on for the others until it ends"
          action={
            <Button variant="primary" className="min-w-48" onClick={() => setStage({ kind: "prejoin" })}>
              Rejoin
            </Button>
          }
        />
      );
    case "removed":
      return <StatusScreen title="Removed from the call" message="The host removed you from this call" />;
    case "ended":
      return <StatusScreen title="This call has ended" message="The room is deleted and its link no longer works" />;
    case "failed":
      return (
        <StatusScreen
          title="Disconnected"
          message={stage.message}
          action={
            <Button variant="primary" className="min-w-48" onClick={() => setStage({ kind: "prejoin" })}>
              Try again
            </Button>
          }
        />
      );
  }
}
