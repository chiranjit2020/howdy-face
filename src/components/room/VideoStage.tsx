"use client";

import { isTrackReference, useIsMuted, useIsSpeaking, VideoTrack, type TrackReferenceOrPlaceholder } from "@livekit/components-react";
import { ParticipantEvent, Track, type Participant } from "livekit-client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MicOffIcon, Sparks } from "@/components/ui/icons";
import { gridShape } from "./grid";
import { useDisplayName } from "./names";
import { initials, toneFor } from "./people";

interface Props {
  tracks: TrackReferenceOrPlaceholder[];
  /** Your own camera from the join page, shown full size until the call connects. */
  preview: MediaStream | null;
  previewName: string;
  canRemove: boolean;
  isHost: (p: Participant) => boolean;
  onRemove: (identity: string) => void;
  emptyText: string;
}

const key = (t: TrackReferenceOrPlaceholder) => `${t.participant.identity}:${t.source}`;

export function VideoStage({ tracks, preview, previewName, canRemove, isHost, onRemove, emptyText }: Props) {
  const portrait = usePortrait();
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare && isTrackReference(t));
  const cameras = tracks.filter((t) => t.source === Track.Source.Camera);

  const tile = (t: TrackReferenceOrPlaceholder, compact = false) => (
    <Tile
      key={key(t)}
      trackRef={t}
      compact={compact}
      onRemove={canRemove && !t.participant.isLocal && !isHost(t.participant) ? () => onRemove(t.participant.identity) : undefined}
    />
  );

  const shell = "flex min-h-0 flex-1 gap-2 p-2";
  const pad = { paddingTop: "max(0.5rem, env(safe-area-inset-top))", paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" };

  // While connecting, you already see yourself: the same camera, no blink.
  if (cameras.length === 0 && !screen) {
    return (
      <div className={shell} style={pad}>
        {preview ? (
          <PreviewTile stream={preview} />
        ) : (
          <div className={`grid flex-1 place-items-center rounded-[20px] ${toneFor(previewName || "you")}`}>
            {emptyText ? (
              <p className="px-6 text-center font-medium text-text-2">{emptyText}</p>
            ) : (
              <Avatar name={previewName} compact={false} />
            )}
          </div>
        )}
      </div>
    );
  }

  if (screen) {
    // Screen share takes the stage; cameras become a strip.
    return (
      <div className={`${shell} ${portrait ? "flex-col" : "flex-row"}`} style={pad}>
        <div className="min-h-0 min-w-0 flex-1">{tile(screen)}</div>
        <div className={`flex shrink-0 gap-2 overflow-auto ${portrait ? "h-28 flex-row" : "w-56 flex-col"}`}>
          {cameras.map((c) => (
            <div key={key(c)} className={portrait ? "aspect-video h-full" : "aspect-video w-full"}>
              {tile(c, true)}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const { cols, rows } = gridShape(cameras.length, portrait);
  return (
    <div
      className="grid min-h-0 flex-1 gap-2 p-2"
      style={{ ...pad, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
    >
      {cameras.map((c) => tile(c))}
    </div>
  );
}

function PreviewTile({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <div className="relative flex-1 overflow-hidden rounded-[20px] bg-sunken">
      <video ref={ref} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />
    </div>
  );
}

function Avatar({ name, compact }: { name: string; compact: boolean }) {
  return (
    <span
      className={`grid place-items-center rounded-full bg-white/70 font-display font-semibold text-text ${compact ? "size-10 text-base" : "size-24 text-4xl"}`}
    >
      {initials(name) || "·"}
    </span>
  );
}

function Tile({ trackRef, compact, onRemove }: { trackRef: TrackReferenceOrPlaceholder; compact: boolean; onRemove?: () => void }) {
  const p = trackRef.participant;
  const speaking = useIsSpeaking(p);
  const videoMuted = useIsMuted(trackRef);
  const micMuted = useIsMuted({ participant: p, source: Track.Source.Microphone });
  const isScreen = trackRef.source === Track.Source.ScreenShare;
  const paused = useBandwidthPaused(trackRef);
  const showVideo = isTrackReference(trackRef) && !videoMuted && !paused;
  const name = useDisplayName(p);
  const label = isScreen ? `${p.isLocal ? "Your" : `${name}'s`} screen` : p.isLocal ? "You" : name;

  return (
    <div
      className={`group relative size-full overflow-hidden rounded-[20px] transition-shadow duration-150 ${showVideo ? "bg-sunken" : toneFor(p.identity)} ${
        speaking && !isScreen ? "shadow-[inset_0_0_0_2px_var(--color-sun)]" : ""
      }`}
    >
      {showVideo ? (
        <VideoTrack
          trackRef={trackRef}
          className={`size-full ${isScreen ? "object-contain" : "object-cover"} ${p.isLocal && !isScreen ? "-scale-x-100" : ""}`}
        />
      ) : (
        <div className="grid size-full place-items-center">
          <Avatar name={name} compact={compact} />
        </div>
      )}
      {paused && (
        <span className="glass absolute left-1/2 top-2.5 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-text-2">
          Weak connection, voice only
        </span>
      )}
      <span className="glass absolute bottom-2.5 left-2.5 flex max-w-[calc(100%-1.25rem)] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-text">
        {micMuted && !isScreen && <MicOffIcon className="size-3.5 shrink-0 text-danger" />}
        <span className="truncate">{label}</span>
        {speaking && !isScreen && <Sparks className="shrink-0 text-sun-hover" />}
      </span>
      {onRemove && !isScreen && (
        <button
          type="button"
          onClick={onRemove}
          className="btn glass absolute right-2.5 top-2.5 min-h-0 px-3 py-1.5 text-xs text-danger opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          Remove
        </button>
      )}
    </div>
  );
}

/**
 * True while the server holds back someone's video because the link can't carry it.
 * Showing their initials then reads as "weak signal"; a frozen last frame reads as "the app hung".
 * Their voice keeps playing either way.
 */
function useBandwidthPaused(trackRef: TrackReferenceOrPlaceholder) {
  const p = trackRef.participant;
  const pub = trackRef.publication;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (p.isLocal) return () => {};
      p.on(ParticipantEvent.TrackStreamStateChanged, notify);
      return () => {
        p.off(ParticipantEvent.TrackStreamStateChanged, notify);
      };
    },
    [p],
  );
  return useSyncExternalStore(
    subscribe,
    () => !p.isLocal && pub?.track?.streamState === Track.StreamState.Paused,
    () => false,
  );
}

function usePortrait() {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait)");
    const update = () => setPortrait(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return portrait;
}
