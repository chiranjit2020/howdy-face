"use client";

import {
  LiveKitRoom,
  RoomAudioRenderer,
  useAudioPlayback,
  useConnectionQualityIndicator,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useTracks,
} from "@livekit/components-react";
import { ConnectionQuality, ConnectionState, DisconnectReason, Track, VideoPresets, type Participant, type RoomOptions } from "livekit-client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Role, RoomMode } from "@/lib/validation";
import { ControlBar } from "./ControlBar";
import type { JoinChoice } from "./PreJoin";
import { VideoStage } from "./VideoStage";

interface Props {
  roomId: string;
  token: string;
  role: Role;
  mode: RoomMode;
  choice: JoinChoice;
  hostSecret?: string;
  onDisconnected: (reason?: DisconnectReason) => void;
}

const roomOptions: RoomOptions = {
  // Subscribe only to visible tiles, at the size they are rendered.
  adaptiveStream: true,
  // Stop encoding simulcast layers that no subscriber is using.
  dynacast: true,
  videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, facingMode: "user" },
  audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  publishDefaults: {
    simulcast: true,
    videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
    // Keep audio intelligible first: Opus with DTX and RED for loss resilience.
    dtx: true,
    red: true,
  },
};

export function CallView({ roomId, token, role, mode, choice, hostSecret, onDisconnected }: Props) {
  // The SFU signaling endpoint is proxied on this same https origin (see server.mjs).
  const serverUrl = useMemo(() => `wss://${window.location.host}`, []);
  const publishes = role !== "viewer";

  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      audio={publishes && choice.mic}
      video={publishes && choice.cam}
      options={roomOptions}
      onDisconnected={onDisconnected}
      className="call-shell relative flex flex-col bg-black"
    >
      <CallInner roomId={roomId} role={role} mode={mode} hostSecret={hostSecret} />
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

function CallInner({ roomId, role, mode, hostSecret }: { roomId: string; role: Role; mode: RoomMode; hostSecret?: string }) {
  const connection = useConnectionState();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
  const { canPlayAudio, startAudio } = useAudioPlayback();
  const [notice, setNotice] = useState<string | null>(null);
  useWakeLock();

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  // In a broadcast only the host appears on stage; viewers are counted, not shown.
  const visible = mode === "broadcast" ? tracks.filter((t) => roleOf(t.participant) === "host") : tracks;

  async function removeParticipant(identity: string) {
    if (!hostSecret) return;
    const res = await fetch(`/api/rooms/${roomId}/participants/${encodeURIComponent(identity)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hostSecret }),
    });
    if (!res.ok) setNotice("Couldn't remove that participant.");
  }

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  return (
    <>
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-4 pb-6 text-sm font-medium"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))", background: "linear-gradient(rgb(0 0 0 / .55), transparent)" }}
      >
        <span className="flex items-center gap-2">
          <span
            aria-hidden
            className={`size-2.5 rounded-full ${connection === ConnectionState.Connected ? (quality === ConnectionQuality.Poor ? "bg-amber-400" : "bg-emerald-400") : "bg-amber-400 animate-pulse"}`}
          />
          <span>
            {connection === ConnectionState.Connected
              ? quality === ConnectionQuality.Poor
                ? "Weak connection"
                : "Connected"
              : connection === ConnectionState.Reconnecting || connection === ConnectionState.SignalReconnecting
                ? "Reconnecting…"
                : "Connecting…"}
          </span>
        </span>
        <span className="flex items-center gap-2">
          {role === "host" && <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-bold text-black">Host</span>}
          <span>
            {participants.length} {mode === "broadcast" ? "in room" : participants.length === 1 ? "person" : "people"}
          </span>
        </span>
      </header>

      <VideoStage
        tracks={visible}
        canRemove={role === "host"}
        isHost={(p) => roleOf(p) === "host"}
        onRemove={removeParticipant}
        emptyText={mode === "broadcast" && role !== "host" ? "Waiting for the host to start…" : "Waiting for others to join. Share the invite link."}
      />

      {!canPlayAudio && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-black/60">
          <Button variant="primary" onClick={() => void startAudio()}>
            Tap to enable sound
          </Button>
        </div>
      )}

      {notice && (
        <div role="status" className="absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-lg bg-surface-2 px-4 py-2 text-sm">
          {notice}
        </div>
      )}

      <ControlBar roomId={roomId} role={role} hostSecret={hostSecret} onNotice={setNotice} />
    </>
  );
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
