"use client";

import {
  isTrackReference,
  LiveKitRoom,
  RoomAudioRenderer,
  useAudioPlayback,
  useConnectionQualityIndicator,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import { ConnectionQuality, ConnectionState, DisconnectReason, Track, type Participant, type Room } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LinkIcon, UsersIcon } from "@/components/ui/icons";
import type { Role, RoomMode } from "@/lib/validation";
import { ControlBar } from "./ControlBar";
import type { JoinChoice } from "./PreJoin";
import { JoinRequests } from "./JoinRequests";
import { NamesProvider } from "./names";
import { useHostAbsence } from "./useHostAbsence";
import { useHostControls } from "./useHostControls";
import { VideoStage } from "./VideoStage";

interface Props {
  room: Room;
  roomId: string;
  /** The link guests use, e.g. https://face.chiranjitkarmakar.com/kmtp-wqrs-bhdz */
  inviteUrl: string;
  token: string;
  serverUrl: string;
  role: Role;
  mode: RoomMode;
  choice: JoinChoice;
  hostSecret?: string;
  /** The host reset the invite; the new code replaces the old in the address bar and share link. */
  onInviteChange: (code: string) => void;
  onDisconnected: (reason?: DisconnectReason) => void;
}

export function CallView({ room, roomId, inviteUrl, token, serverUrl, role, mode, choice, hostSecret, onInviteChange, onDisconnected }: Props) {
  return (
    <LiveKitRoom
      room={room}
      serverUrl={serverUrl}
      token={token}
      connect
      // Devices are not reopened: the join page's own tracks are published below.
      audio={false}
      video={false}
      onDisconnected={onDisconnected}
      className="call-shell relative flex flex-col bg-page"
    >
      <NamesProvider myName={choice.displayName} canSend={role !== "viewer"}>
        <CallInner roomId={roomId} inviteUrl={inviteUrl} role={role} mode={mode} choice={choice} hostSecret={hostSecret} onInviteChange={onInviteChange} />
      </NamesProvider>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

function roleOf(p: Participant): Role | undefined {
  try {
    return (JSON.parse(p.metadata ?? "{}") as { role?: Role }).role;
  } catch {
    return undefined;
  }
}

function CallInner({
  roomId,
  inviteUrl,
  role,
  mode,
  choice,
  hostSecret,
  onInviteChange,
}: {
  roomId: string;
  inviteUrl: string;
  role: Role;
  mode: RoomMode;
  choice: JoinChoice;
  hostSecret?: string;
  onInviteChange: (code: string) => void;
}) {
  const connection = useConnectionState();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
  const { canPlayAudio, startAudio } = useAudioPlayback();
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const idle = useIdle(3000);
  useWakeLock();
  usePublishPreview(choice, role !== "viewer", setNotice);
  const host = useHostControls(roomId, role === "host" ? hostSecret : undefined, setNotice);

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  // In a broadcast only the host appears on stage; viewers are counted, not shown.
  const visible = mode === "broadcast" ? tracks.filter((t) => roleOf(t.participant) === "host") : tracks;
  const connected = connection === ConnectionState.Connected;
  const alone = connected && participants.length <= 1;
  // Controls step aside when nobody touches the screen, so the call is just faces.
  const controlsHidden = idle && !alone && !menuOpen;
  const hostAway = useHostAbsence(roomId, mode === "broadcast" && role === "viewer" && connected, participants.some((p) => roleOf(p) === "host"));

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  const share = useCallback(async () => {
    const url = inviteUrl;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        // Messaging apps put the text before the link, and the link unfolds into the HowdyFace card.
        await navigator.share({ title: "HowdyFace", text: "Join my video call on HowdyFace", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNotice("Invite link copied");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNotice("Couldn't copy. Copy the address bar instead");
    }
  }, [inviteUrl]);

  async function removeParticipant(identity: string) {
    if (!hostSecret) return;
    const res = await fetch(`/api/rooms/${roomId}/participants/${encodeURIComponent(identity)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hostSecret }),
    });
    // They could come back with the link; say how to keep them out.
    setNotice(res.ok ? "Removed. To keep them out, reset the invite link" : "Couldn't remove that person");
  }

  async function resetInvite() {
    const code = await host.resetInvite();
    if (!code) return;
    onInviteChange(code);
    setNotice("New invite link ready. The old one no longer works");
  }

  // One dot and a word, no pill: it reads as information, not as a button.
  const signal: { label: string; dot: string } =
    connection === ConnectionState.Disconnected
      ? { label: "Disconnected", dot: "bg-danger" }
      : connection === ConnectionState.Reconnecting || connection === ConnectionState.SignalReconnecting
        ? { label: "Reconnecting…", dot: "bg-sky" }
        : !connected
          ? { label: "Connecting…", dot: "bg-sky" }
          : quality === ConnectionQuality.Poor
            ? { label: "Weak connection", dot: "bg-amber" }
            : { label: "Connected", dot: "bg-online" };
  // The label sits on the top-left tile: white on video, dark ink on a light camera-off tile.
  const topLeft = visible.find((t) => t.source === Track.Source.ScreenShare) ?? visible[0];
  const onVideo = connected
    ? !!topLeft && isTrackReference(topLeft) && !topLeft.publication.isMuted
    : choice.cam && !!choice.stream;
  // Announced to screen readers only when something needs attention.
  const status = signal.label === "Connected" ? null : signal.label;

  const fade = `transition-[opacity,transform] duration-200 ease-[var(--ease-out)] ${controlsHidden ? "pointer-events-none opacity-0" : "opacity-100"}`;

  return (
    <>
      <VideoStage
        tracks={visible}
        preview={connected ? null : choice.cam ? choice.stream : null}
        previewName={choice.displayName}
        canRemove={role === "host"}
        isHost={(p) => roleOf(p) === "host"}
        onRemove={removeParticipant}
        emptyText={mode === "broadcast" && role !== "host" ? "Waiting for the host to start" : ""}
      />

      <div
        data-connection={connected ? "connected" : "connecting"}
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex min-h-9 items-start justify-between p-4 ${fade}`}
        style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}
      >
        <span
          className={`flex h-9 items-center gap-2 pl-1 text-sm font-semibold transition-colors duration-150 ${
            onVideo ? "text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]" : "text-text"
          }`}
        >
          {/* A soft shadow, like the text's, keeps the dot visible on any video without a border. */}
          <span className={`size-2.5 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.45)] transition-colors duration-150 ${signal.dot}`} aria-hidden />
          {signal.label}
        </span>
        {/* Alone, "You're the first one here" already says it. */}
        {connected && participants.length > 1 && (
          <span className="glass ml-auto flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium tabular-nums text-text" aria-label={`${participants.length} ${participants.length === 1 ? "person" : "people"}`}>
            <UsersIcon className="size-[18px]" />
            {participants.length}
          </span>
        )}
      </div>

      {alone && mode === "meeting" && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center p-6">
          <div className="glass appear pointer-events-auto flex flex-col items-center gap-3 rounded-[24px] px-6 py-5 text-center">
            <p className="font-display text-lg font-semibold">You&apos;re the first one here</p>
            <Button variant="primary" onClick={() => void share()}>
              <LinkIcon className="size-5" />
              Invite people
            </Button>
          </div>
        </div>
      )}

      {!canPlayAudio && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-page/50 backdrop-blur-sm">
          <Button variant="primary" className="h-12 px-6" onClick={() => void startAudio()}>
            Tap to turn on sound
          </Button>
        </div>
      )}

      {hostAway && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center p-6">
          <div className="glass appear flex max-w-xs flex-col items-center gap-1 rounded-[24px] px-6 py-5 text-center">
            <p className="font-display text-lg font-semibold">The host stepped away</p>
            <p className="text-balance text-sm text-text-2">The broadcast ends if they aren&apos;t back within 2 minutes</p>
          </div>
        </div>
      )}

      <div
        className="pointer-events-none absolute inset-x-0 top-16 z-30 flex flex-col items-center gap-2 px-4"
        style={{ marginTop: "env(safe-area-inset-top)" }}
      >
        {notice && (
          <div role="status" className="glass appear rounded-full px-4 py-2 text-center text-sm font-medium">
            {notice}
          </div>
        )}
        <JoinRequests requests={host.requests} onDecide={(id, admit) => void host.decide(id, admit)} />
      </div>

      <div className={fade}>
        <ControlBar
          roomId={roomId}
          role={role}
          hostSecret={hostSecret}
          onNotice={setNotice}
          onShare={share}
          askToJoin={host.askToJoin}
          onToggleAskToJoin={() => void host.toggleAskToJoin()}
          onResetInvite={resetInvite}
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />
      </div>
      <span className="sr-only" aria-live="polite">
        {status ?? ""}
      </span>
    </>
  );
}

/**
 * Publishes the join page's camera and microphone once connected, so the picture never blinks and the
 * browser never asks again. Tracks the person switched off there are stopped instead (camera light off).
 */
function usePublishPreview(choice: JoinChoice, publishes: boolean, onNotice: (m: string) => void) {
  const room = useRoomContext();
  const connection = useConnectionState();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || connection !== ConnectionState.Connected) return;
    done.current = true;
    const stream = choice.stream;
    const video = stream?.getVideoTracks()[0];
    const audio = stream?.getAudioTracks()[0];
    if (!publishes) {
      stream?.getTracks().forEach((t) => t.stop());
      return;
    }
    const lp = room.localParticipant;
    (async () => {
      try {
        if (video && choice.cam) {
          video.enabled = true;
          await lp.publishTrack(video, { source: Track.Source.Camera });
        } else video?.stop();
        if (audio && choice.mic) {
          audio.enabled = true;
          await lp.publishTrack(audio, { source: Track.Source.Microphone });
        } else audio?.stop();
      } catch {
        onNotice("Couldn't start your camera or microphone");
      }
    })();
  }, [connection, room, choice, publishes, onNotice]);
}

/** True after `ms` without a touch, click, mouse move or key press. */
function useIdle(ms: number) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    wake();
    const events = ["pointerdown", "pointermove", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      clearTimeout(t);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, [ms]);
  return idle;
}

/** Keeps the screen awake during a call where the Screen Wake Lock API exists. */
function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen");
      } catch {
        /* denied or unsupported: harmless */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, []);
}
