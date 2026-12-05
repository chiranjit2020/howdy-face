"use client";

import { isTrackReference, useIsMuted, useIsSpeaking, VideoTrack, type TrackReferenceOrPlaceholder } from "@livekit/components-react";
import { Track, type Participant } from "livekit-client";
import { useEffect, useState } from "react";
import { MicOffIcon } from "@/components/ui/icons";
import { gridShape } from "./grid";

interface Props {
  tracks: TrackReferenceOrPlaceholder[];
  canRemove: boolean;
  isHost: (p: Participant) => boolean;
  onRemove: (identity: string) => void;
  emptyText: string;
}

const key = (t: TrackReferenceOrPlaceholder) => `${t.participant.identity}:${t.source}`;

export function VideoStage({ tracks, canRemove, isHost, onRemove, emptyText }: Props) {
  const portrait = usePortrait();
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare && isTrackReference(t));
  const cameras = tracks.filter((t) => t.source === Track.Source.Camera);
  const onlyMe = cameras.length === 1 && cameras[0]?.participant.isLocal && !screen;

  const tile = (t: TrackReferenceOrPlaceholder, compact = false) => (
    <Tile
      key={key(t)}
      trackRef={t}
      compact={compact}
      host={isHost(t.participant)}
      onRemove={canRemove && !t.participant.isLocal && !isHost(t.participant) ? () => onRemove(t.participant.identity) : undefined}
    />
  );

  if (screen) {
    // Screen share takes the stage; cameras become a strip.
    return (
      <div className={`flex min-h-0 flex-1 gap-1 p-1 ${portrait ? "flex-col" : "flex-row"}`}>
        <div className="min-h-0 min-w-0 flex-1">{tile(screen)}</div>
        <div className={`flex shrink-0 gap-1 overflow-auto ${portrait ? "h-28 flex-row" : "w-56 flex-col"}`}>
          {cameras.map((c) => (
            <div key={key(c)} className={portrait ? "aspect-video h-full" : "aspect-video w-full"}>
              {tile(c, true)}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (cameras.length === 0) {
    return <div className="grid flex-1 place-items-center p-6 text-center text-muted">{emptyText}</div>;
  }

  const { cols, rows } = gridShape(cameras.length, portrait);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        className="grid min-h-0 flex-1 gap-1 p-1"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {cameras.map((c) => tile(c))}
      </div>
      {onlyMe && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-sm font-medium text-white/80 drop-shadow">
          {emptyText}
        </p>
      )}
    </div>
  );
}

function Tile({ trackRef, compact, host, onRemove }: { trackRef: TrackReferenceOrPlaceholder; compact: boolean; host: boolean; onRemove?: () => void }) {
  const p = trackRef.participant;
  const speaking = useIsSpeaking(p);
  const videoMuted = useIsMuted(trackRef);
  const micMuted = useIsMuted({ participant: p, source: Track.Source.Microphone });
  const isScreen = trackRef.source === Track.Source.ScreenShare;
  const showVideo = isTrackReference(trackRef) && !videoMuted;
  const name = p.name || "Guest";

  return (
    <div
      className={`group relative size-full overflow-hidden rounded-xl bg-surface transition-shadow ${
        speaking && !isScreen ? "shadow-[inset_0_0_0_3px_var(--color-brand)]" : ""
      }`}
    >
      {showVideo ? (
        <VideoTrack
          trackRef={trackRef}
          className={`size-full ${isScreen ? "object-contain" : "object-cover"} ${p.isLocal && !isScreen ? "-scale-x-100" : ""}`}
        />
      ) : (
        <div className="grid size-full place-items-center">
          <span className={`grid place-items-center rounded-full bg-surface-2 font-bold ${compact ? "size-10 text-base" : "size-20 text-3xl"}`}>
            {initials(name)}
          </span>
        </div>
      )}
      {/* Labels sit inside the tile with a bottom gradient so they never cover faces. */}
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-6 text-xs font-medium">
        {micMuted && !isScreen && <MicOffIcon className="size-4 shrink-0 text-red-400" />}
        <span className="truncate">
          {isScreen ? `${name}'s screen` : name}
          {p.isLocal && !isScreen ? " (you)" : ""}
        </span>
        {host && !isScreen && <span className="rounded bg-accent px-1 text-[10px] font-bold text-black">HOST</span>}
      </div>
      {onRemove && !isScreen && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute right-2 top-2 rounded-md bg-black/60 px-2 py-1 text-xs font-semibold opacity-100 transition-opacity focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          Remove
        </button>
      )}
    </div>
  );
}

function initials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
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
