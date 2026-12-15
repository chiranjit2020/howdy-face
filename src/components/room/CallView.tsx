"use client";

import {
  isTrackReference,
  LiveKitRoom,
  RoomAudioRenderer,
  useAudioPlayback,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  LocalAudioTrack,
  LocalVideoTrack,
  RoomEvent,
  Track,
  type LocalTrack,
  type Participant,
  type Room,
  type RoomConnectOptions,
} from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LinkIcon } from "@/components/ui/icons";
import { CAMERA_CONSTRAINTS, MIC_CONSTRAINTS } from "@/features/media-devices/usePreviewMedia";
import { callStart, formatDuration } from "@/lib/duration";
import type { CallKey } from "@/lib/e2ee-key";
import type { Role, RoomMode } from "@/lib/validation";
import { ConnectionPanel } from "./ConnectionPanel";
import { ControlBar } from "./ControlBar";
import type { JoinChoice } from "./PreJoin";
import { useCallKey, type CallCrypto } from "./e2ee";
import { JoinRequests } from "./JoinRequests";
import { setFacesYou } from "./facing";
import { NamesProvider } from "./names";
import { testFlag } from "./roomOptions";
import { PeoplePanel } from "./PeoplePanel";
import { useHostAbsence } from "./useHostAbsence";
import { useHostControls } from "./useHostControls";
import { useNetwork } from "./useNetwork";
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
  /** End-to-end encryption for this call (null: a call made before it existed). */
  crypto: CallCrypto | null;
  callKey?: CallKey;
  /** The call switched to a new key (the host reset the link). */
  onKeyChange: (key: CallKey) => void;
  onDisconnected: (reason?: DisconnectReason) => void;
  /** When the call reaches its 4-hour limit, on this device's clock. */
  endsAt: number;
}

export function CallView({ room, roomId, inviteUrl, token, serverUrl, role, mode, choice, hostSecret, onInviteChange, crypto, callKey, onKeyChange, onDisconnected, endsAt }: Props) {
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
      connectOptions={connectOptions()}
      className="call-shell relative flex flex-col bg-page"
    >
      <NamesProvider myName={choice.displayName} canSend={role !== "viewer"}>
        <CallInner
          roomId={roomId}
          inviteUrl={inviteUrl}
          role={role}
          mode={mode}
          choice={choice}
          hostSecret={hostSecret}
          onInviteChange={onInviteChange}
          crypto={crypto}
          callKey={callKey}
          onKeyChange={onKeyChange}
          endsAt={endsAt}
        />
      </NamesProvider>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

/** On a test run with the relay flag set: TURN relay only (see `testFlag`). */
function connectOptions(): RoomConnectOptions | undefined {
  return testFlag("relay") ? { rtcConfig: { iceTransportPolicy: "relay" } } : undefined;
}

const isHost = (p: Participant) => roleOf(p) === "host";

/** Says so when someone's audio or video can't be decrypted (they joined with an old link). */
function useDecryptionNotice(onNotice: (m: string) => void) {
  const room = useRoomContext();
  useEffect(() => {
    let last = 0;
    const onError = () => {
      if (Date.now() - last < 15_000) return;
      last = Date.now();
      onNotice("Someone's video can't be decrypted. They may have an old link");
    };
    room.on(RoomEvent.EncryptionError, onError);
    return () => {
      room.off(RoomEvent.EncryptionError, onError);
    };
  }, [room, onNotice]);
}

/** A heads-up 5 minutes before the call reaches its time limit. */
function useEndingNotice(endsAt: number, onNotice: (m: string) => void) {
  useEffect(() => {
    const left = endsAt - Date.now();
    const t = setTimeout(
      () => {
        const min = Math.max(1, Math.round((endsAt - Date.now()) / 60_000));
        onNotice(`This call reaches its 4-hour limit in ${min} ${min === 1 ? "minute" : "minutes"}`);
      },
      Math.max(0, left - 5 * 60_000),
    );
    return () => clearTimeout(t);
  }, [endsAt, onNotice]);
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
  crypto,
  callKey,
  onKeyChange,
  endsAt,
}: {
  roomId: string;
  inviteUrl: string;
  role: Role;
  mode: RoomMode;
  choice: JoinChoice;
  hostSecret?: string;
  onInviteChange: (code: string) => void;
  crypto: CallCrypto | null;
  callKey?: CallKey;
  onKeyChange: (key: CallKey) => void;
  endsAt: number;
}) {
  const connection = useConnectionState();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const { canPlayAudio, startAudio } = useAudioPlayback();
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [connOpen, setConnOpen] = useState(false);
  const idle = useIdle(3000);
  useWakeLock();
  usePublishPreview(choice, role !== "viewer", setNotice);
  useResumeAfterBackground();
  const host = useHostControls(roomId, role === "host" ? hostSecret : undefined, setNotice);
  const rotateKey = useCallKey(crypto, callKey, isHost, onKeyChange);
  useDecryptionNotice(setNotice);
  useEndingNotice(endsAt, setNotice);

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
  const controlsHidden = idle && !alone && !menuOpen && !peopleOpen && !connOpen;
  const net = useNetwork(connected, role !== "viewer", setNotice);
  const quality = net.quality;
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
    // A new key too: anyone removed before the reset can't decrypt what follows, even with the old link.
    const key = await rotateKey().catch(() => null);
    onInviteChange(code);
    setNotice(key === null ? "New invite link ready, but the call key couldn't change" : "New invite link ready. The old one no longer works");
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
  // In a two-person call the big picture is the other person, or you after a swap.
  const cams = visible.filter((t) => t.source === Track.Source.Camera);
  const oneToOne = cams.length === 2 && visible.length === 2 && cams.some((t) => t.participant.isLocal);
  const topLeft = oneToOne
    ? cams.find((t) => t.participant.isLocal === swapped)
    : (visible.find((t) => t.source === Track.Source.ScreenShare) ?? visible[0]);
  const onVideo = connected
    ? !!topLeft && isTrackReference(topLeft) && !topLeft.publication.isMuted
    : choice.cam && !!choice.stream;
  // All well and someone else here: the green dot says "connected", the words give the call time.
  const duration = useCallDuration(participants);
  const showTime = signal.label === "Connected" && duration !== null;
  // Announced to screen readers only when something needs attention.
  const status = signal.label === "Connected" ? null : signal.label;

  const fade = `transition-[opacity,transform] duration-200 ease-[var(--ease-out)] ${controlsHidden ? "pointer-events-none opacity-0" : "opacity-100"}`;

  return (
    <>
      <VideoStage
        tracks={visible}
        preview={connected ? null : choice.cam ? choice.stream : null}
        previewName={choice.displayName}
        emptyText={mode === "broadcast" && role !== "host" ? "Waiting for the host to start" : ""}
        controlsVisible={!controlsHidden}
        swapped={swapped}
        onSwap={() => setSwapped(!swapped)}
      />

      {/* The HowdyFace bubble in the corner: stays when the controls fade. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a tiny static icon; no resizing needed */}
      <img
        src="/brand/howdyface-mark-192.png"
        alt="HowdyFace"
        width={36}
        height={36}
        className="pointer-events-none absolute left-4 z-20 size-9"
        style={{ top: "max(1rem, env(safe-area-inset-top))" }}
      />

      <div
        data-connection={connected ? "connected" : "connecting"}
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex min-h-9 items-start justify-between p-4 pl-[3.75rem] ${fade}`}
        style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}
      >
        <ConnectionPanel
          label={showTime ? `Connected, call time ${duration}. Connection details` : `${signal.label}, connection details`}
          className={`flex h-9 items-center gap-2 px-1 text-sm font-semibold transition-colors duration-150 ${
            onVideo ? "text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]" : "text-text"
          }`}
          stats={net.stats}
          quality={quality}
          reconnects={net.reconnects}
          encrypted={!!crypto}
          open={connOpen}
          setOpen={setConnOpen}
        >
          {/* A soft shadow, like the text's, keeps the dot visible on any video without a border. */}
          <span className={`size-2.5 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.45)] transition-colors duration-150 ${signal.dot}`} aria-hidden />
          {showTime ? <time className="tabular-nums">{duration}</time> : signal.label}
        </ConnectionPanel>
        {/* Alone, "You're the first one here" already says it. */}
        {connected && participants.length > 1 && (
          <PeoplePanel
            participants={participants}
            roleOf={roleOf}
            onRemove={role === "host" ? (id) => void removeParticipant(id) : undefined}
            open={peopleOpen}
            setOpen={setPeopleOpen}
          />
        )}
      </div>

      {/* Alone: a small card in the top-right corner, clear of the face in the middle. */}
      {alone && mode === "meeting" && (
        <div
          className="appear absolute right-4 z-20 flex h-9 items-center gap-3"
          style={{ top: "max(1rem, env(safe-area-inset-top))" }}
        >
          {/* Phones show the button alone, so it stays clear of the connection label. */}
          <p className={`hidden text-sm font-semibold sm:block ${onVideo ? "text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]" : "text-text"}`}>
            You&apos;re the first one here
          </p>
          <Button variant="primary" className="!min-h-8 gap-1.5 !px-3 text-sm" aria-label="Invite people" onClick={() => void share()}>
            <LinkIcon className="size-4" />
            Invite
          </Button>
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
    setFacesYou(true); // the join page always opens the front camera
    (async () => {
      try {
        // Wrapped as tracks LiveKit manages (userProvidedTrack = false), not raw tracks:
        // only then does LiveKit reopen a camera or mic that the phone stopped while the
        // app was in the background, and switch the camera light off when it is turned off.
        if (video && choice.cam) {
          video.enabled = true;
          await lp.publishTrack(new LocalVideoTrack(video, CAMERA_CONSTRAINTS, false), { source: Track.Source.Camera });
        } else video?.stop();
        if (audio && choice.mic) {
          audio.enabled = true;
          await lp.publishTrack(new LocalAudioTrack(audio, MIC_CONSTRAINTS, false), { source: Track.Source.Microphone });
        } else audio?.stop();
      } catch {
        onNotice("Couldn't start your camera or microphone");
      }
    })();
  }, [connection, room, choice, publishes, onNotice]);
}

/**
 * Phones can stop the camera and mic while the app is in the background, for example
 * while the host shares the link on WhatsApp. LiveKit usually reopens them; if it hasn't
 * shortly after the person is back, this turns on again whatever was on when they left.
 * Nobody can change a toggle while the page is hidden, so that snapshot is their choice.
 */
function useResumeAfterBackground() {
  const room = useRoomContext();
  useEffect(() => {
    const sources = [Track.Source.Camera, Track.Source.Microphone] as const;
    const isOn = (s: Track.Source) => {
      const pub = room.localParticipant.getTrackPublication(s);
      return !!pub?.track && !pub.isMuted;
    };
    let wasOn: Track.Source[] | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const revive = async (s: Track.Source) => {
      const pub = room.localParticipant.getTrackPublication(s);
      const track = pub?.track as LocalTrack | undefined;
      if (!pub || !track) return;
      const media = track.mediaStreamTrack;
      if (media.readyState === "ended" || media.muted) await track.restartTrack().catch(() => {});
      if (pub.isMuted) await track.unmute().catch(() => {});
    };

    const onVisibility = () => {
      clearTimeout(timer);
      if (document.visibilityState === "hidden") {
        wasOn ??= sources.filter(isOn);
        return;
      }
      const toRevive = wasOn ?? [];
      wasOn = null;
      if (!toRevive.length) return;
      // LiveKit's own recovery gets the first go.
      timer = setTimeout(() => toRevive.forEach((s) => void revive(s)), 1200);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [room]);
}

/** The call's running time, ticking each second; null until a second person arrives. */
function useCallDuration(participants: Participant[]): string | null {
  const start = callStart(participants.map((p) => p.joinedAt));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (start === null) return;
    // Tick on the call's whole seconds, so phones side by side change at the same moment.
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      t = setTimeout(tick, 1000 - ((n - start) % 1000) + 5);
    };
    tick();
    return () => clearTimeout(t);
  }, [start]);
  return start === null ? null : formatDuration(now - start);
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
