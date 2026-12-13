"use client";

import { useEffect, useState } from "react";
import { DisconnectReason, Room, RoomEvent } from "livekit-client";
import { Button } from "@/components/ui/Button";
import { usePreviewMedia } from "@/features/media-devices/usePreviewMedia";
import { formatKeyParam, type CallKey } from "@/lib/e2ee-key";
import { inviteFragment, inviteUrl, parseFragment } from "@/lib/fragment";
import { modeFromCode } from "@/lib/invite-code";
import type { Role, RoomMode } from "@/lib/validation";
import { CallView } from "./CallView";
import { createCallCrypto, guardEncryption } from "./e2ee";
import { PreJoin, type JoinChoice } from "./PreJoin";
import { roomOptions, testFlag } from "./roomOptions";
import { StatusScreen } from "./StatusScreen";
import { TopBar } from "./Brand";

type Stage =
  | { kind: "loading" }
  | { kind: "invalid" }
  | { kind: "insecure" }
  | { kind: "unsupported" }
  | { kind: "nokey" }
  | { kind: "prejoin" }
  | { kind: "call"; token: string; serverUrl: string; role: Role; mode: RoomMode; choice: JoinChoice; endsAt: number }
  | { kind: "waiting"; requestId: string; requestSecret: string; choice: JoinChoice }
  | { kind: "declined" }
  | { kind: "timedout" }
  | { kind: "left" }
  | { kind: "removed" }
  | { kind: "ended" }
  | { kind: "failed"; message: string };

type Admitted = { token: string; url: string | null; role: Role; mode: RoomMode; roomId: string; e2ee?: boolean; msLeft: number };

interface Secrets {
  invite?: string;
  host?: string;
  mode?: RoomMode;
  /** The end-to-end key from the link's fragment; replaced when the host resets the link. */
  key?: CallKey;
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
  // With a key in the link, everything this app sends into the call is encrypted with it.
  const [crypto] = useState(createCallCrypto);
  const [room] = useState(() => new Room(crypto ? { ...roomOptions, encryption: crypto } : roomOptions));
  useEffect(() => {
    if (testFlag("debug")) (window as unknown as { hfRoom?: Room }).hfRoom = room;
  }, [room]);
  // Never send anything unencrypted into an encrypted call: leave instead, and say why.
  useEffect(() => guardEncryption(room, () => setStage({ kind: "unsupported" })), [room]);

  const endsAt = stage.kind === "call" ? stage.endsAt : null;
  // If the host ends the call while this app's connection is down, LiveKit lets it reconnect into
  // a new, empty room with the same name. So after every reconnect, ask whether the call is over.
  // Ask too when its time is up (4 hours): the server has forgotten the room and then closes it.
  useEffect(() => {
    if (endsAt === null || !roomId) return;
    let stopped = false;
    const check = async () => {
      for (let i = 0; i < 4 && !stopped; i++) {
        const res = await fetch(`/api/rooms/${roomId}/host-check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }).catch(() => null);
        if (stopped) return;
        if (res?.ok) {
          if (((await res.json()) as { state: string }).state !== "ended" || stopped) return;
          sessionStorage.removeItem(hostKey(roomId));
          setStage({ kind: "ended" });
          return void room.disconnect();
        }
        await new Promise((r) => setTimeout(r, 3000)); // the network may still be settling
      }
    };
    const onReconnected = () => void check();
    room.on(RoomEvent.Reconnected, onReconnected);
    const timeUp = setTimeout(() => void check(), Math.max(0, endsAt - Date.now()) + 2000);
    return () => {
      stopped = true;
      clearTimeout(timeUp);
      room.off(RoomEvent.Reconnected, onReconnected);
    };
  }, [endsAt, roomId, room]);

  const willPublish = !!secrets.host || secrets.mode !== "broadcast";
  // The camera and microphone opened on the join page are handed straight into the call (no second
  // permission prompt, no black flash); they are released when the person leaves the call.
  // Kept open while waiting for the host, so joining after "Admit" is instant.
  const media = usePreviewMedia((stage.kind === "prejoin" || stage.kind === "waiting" || stage.kind === "call") && willPublish);

  // Read secrets from the fragment once. The host secret moves to sessionStorage
  // and is removed from the address bar, so the address bar never shows it.
  // Runs once per link. It reads the id from the link (never the one learned on joining),
  // so joining doesn't re-run it.
  useEffect(() => {
    const frag = parseFragment(window.location.hash);
    // A link with a key needs a browser that can encrypt frames (all current ones can).
    const ready = () => (!window.isSecureContext ? { kind: "insecure" as const } : frag.key && !crypto ? { kind: "unsupported" as const } : null);
    if (code) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only state
      setSecrets({ invite: code, mode: modeFromCode(code), key: frag.key });
      setStage(ready() ?? { kind: "prejoin" });
      return;
    }
    if (!knownRoomId) return;
    let host = frag.host;
    if (host) sessionStorage.setItem(hostKey(knownRoomId), host);
    else host = sessionStorage.getItem(hostKey(knownRoomId)) ?? undefined;
    if (frag.host && frag.invite) {
      history.replaceState(null, "", window.location.pathname + inviteFragment(frag.invite, frag.mode ?? "meeting", frag.key));
    }
    setSecrets({ invite: frag.invite, host, mode: frag.mode, key: frag.key });
    const blocked = ready();
    if (blocked) setStage(blocked);
    else if (!frag.invite && !host) setStage({ kind: "invalid" });
    else setStage({ kind: "prejoin" });
  }, [knownRoomId, code, crypto]);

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
      if (res.status === 202) {
        // The waiting room is on: wait for the host's answer.
        const w = (await res.json()) as { roomId: string; requestId: string; requestSecret: string; e2ee?: boolean };
        if (w.e2ee && !secrets.key) return setStage({ kind: "nokey" });
        setRoomId(w.roomId);
        return setStage({ kind: "waiting", requestId: w.requestId, requestSecret: w.requestSecret, choice });
      }
      await enterCall((await res.json()) as Admitted, choice);
    } catch (e) {
      setJoinError((e as Error).message);
    } finally {
      setJoining(false);
    }
  }

  async function enterCall(data: Admitted, choice: JoinChoice) {
    // An encrypted call without the key would be silence and black tiles for everyone.
    if (data.e2ee && !secrets.key) return setStage({ kind: "nokey" });
    if (crypto && secrets.key) {
      await crypto.keyProvider.use(secrets.key);
      await room.setE2EEEnabled(true);
    }
    setRoomId(data.roomId);
    // On the LAN the server proxies signaling on this origin; online it is LiveKit Cloud.
    const url = data.url ?? `wss://${window.location.host}`;
    setStage({ kind: "call", token: data.token, serverUrl: url, role: data.role, mode: data.mode, choice, endsAt: Date.now() + data.msLeft });
  }

  // Waiting for the host: check in every 2 s until let in, declined, or timed out.
  const waitingId = stage.kind === "waiting" ? stage.requestId : null;
  useEffect(() => {
    if (stage.kind !== "waiting") return;
    const { requestId, requestSecret, choice } = stage;
    let stopped = false;
    const tick = async () => {
      const res = await fetch(`/api/rooms/${roomId}/requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestSecret }),
      }).catch(() => null);
      if (stopped) return;
      if (res?.status === 410) return setStage({ kind: "ended" });
      if (res?.status === 409) return setStage({ kind: "failed", message: "The call filled up while you were waiting" });
      const data = res?.ok ? ((await res.json()) as Admitted | { state: string }) : null;
      if (stopped) return;
      if (data && "token" in data) return void enterCall(data, choice);
      if (data?.state === "rejected") return setStage({ kind: "declined" });
      if (data?.state === "expired") return setStage({ kind: "timedout" });
      timer = setTimeout(() => void tick(), 2000); // still waiting, or a network blip
    };
    let timer = setTimeout(() => void tick(), 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one loop per request
  }, [waitingId]);

  function cancelWaiting() {
    if (stage.kind !== "waiting") return;
    void fetch(`/api/rooms/${roomId}/requests/${stage.requestId}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestSecret: stage.requestSecret }),
    }).catch(() => {});
    setStage({ kind: "prejoin" });
  }

  function onDisconnected(reason?: DisconnectReason) {
    if (reason === DisconnectReason.ROOM_DELETED) {
      sessionStorage.removeItem(hostKey(roomId));
      setStage({ kind: "ended" });
    } else if (reason === DisconnectReason.PARTICIPANT_REMOVED) setStage({ kind: "removed" });
    else if (reason === DisconnectReason.CLIENT_INITIATED) {
      // Leaving by pressing the button; not when the app itself left and already says why.
      setStage((s) => (s.kind === "call" ? { kind: "left" } : s));
    } else setStage({ kind: "failed", message: "The connection to the call was lost" });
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
    case "unsupported":
      return (
        <StatusScreen
          title="This browser can't join encrypted calls"
          message="Update it, or open the link in a current Chrome, Safari, Firefox or Edge. If an extension makes your browser pose as another one, turn it off"
        />
      );
    case "nokey":
      return (
        <StatusScreen
          title="Open the whole invite link"
          message="This call is end-to-end encrypted. Its key is in the full link you were sent, so a typed code isn't enough"
        />
      );
    case "prejoin":
      return (
        <PreJoin isHost={!!secrets.host} willPublish={willPublish} media={media} busy={joining} error={joinError} onJoin={join} />
      );
    case "call":
      return (
        <CallView
          room={room}
          roomId={roomId}
          inviteUrl={inviteUrl(window.location.origin, roomId, secrets.invite ?? "", stage.mode, secrets.key)}
          crypto={secrets.key ? crypto : null}
          callKey={secrets.key}
          onKeyChange={(key) => {
            setSecrets((s) => ({ ...s, key }));
            // A reload then still has the key in use.
            const h = parseFragment(window.location.hash);
            history.replaceState(
              null,
              "",
              window.location.pathname + (h.invite ? inviteFragment(h.invite, stage.mode, key) : `#k=${formatKeyParam(key)}`),
            );
          }}
          token={stage.token}
          serverUrl={stage.serverUrl}
          role={stage.role}
          mode={stage.mode}
          choice={stage.choice}
          endsAt={stage.endsAt}
          hostSecret={stage.role === "host" ? secrets.host : undefined}
          onInviteChange={(invite) => {
            setSecrets((s) => ({ ...s, invite }));
            // The host's own tab keeps the room id; only the invite in the fragment changes.
            history.replaceState(null, "", window.location.pathname + inviteFragment(invite, stage.mode, parseFragment(window.location.hash).key));
          }}
          onDisconnected={onDisconnected}
        />
      );
    case "waiting":
      return (
        <StatusScreen
          title="Waiting for the host to let you in"
          message={`They'll see your name, ${stage.choice.displayName}`}
          secondary={
            <button
              type="button"
              onClick={cancelWaiting}
              className="rounded-full px-4 py-2 text-sm font-semibold text-white/90 underline-offset-4 transition-colors duration-100 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-white"
            >
              Cancel
            </button>
          }
        />
      );
    case "declined":
      return (
        <StatusScreen
          title="The host didn't let you in"
          message="You can ask again if you think it was a mistake"
          action={
            <Button variant="primary" className="min-w-48" onClick={() => setStage({ kind: "prejoin" })}>
              Ask again
            </Button>
          }
        />
      );
    case "timedout":
      return (
        <StatusScreen
          title="Nobody answered"
          message="Your request to join timed out"
          action={
            <Button variant="primary" className="min-w-48" onClick={() => setStage({ kind: "prejoin" })}>
              Ask again
            </Button>
          }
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
          offerInstall
        />
      );
    case "removed":
      return <StatusScreen title="Removed from the call" message="The host removed you from this call" />;
    case "ended":
      return <StatusScreen title="This call has ended" message="The room is deleted and its link no longer works" offerInstall />;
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
