"use client";

import {
  isTrackReference,
  useIsMuted,
  useIsSpeaking,
  useSpeakingParticipants,
  VideoTrack,
  type TrackReferenceOrPlaceholder,
} from "@livekit/components-react";
import { ParticipantEvent, Track, type Participant } from "livekit-client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MicOffIcon, Sparks } from "@/components/ui/icons";
import { bento } from "./grid";
import { useFacesYou } from "./facing";
import { useDisplayName } from "./names";
import { initials, toneFor } from "./people";

interface Props {
  tracks: TrackReferenceOrPlaceholder[];
  /** Your own camera from the join page, shown full size until the call connects. */
  preview: MediaStream | null;
  previewName: string;
  emptyText: string;
  /** While the control bar shows, name labels near the bottom step up out of its way. */
  controlsVisible: boolean;
  /** Two-person call: you in the big picture instead of them. */
  swapped: boolean;
  onSwap: () => void;
}

type Variant = "grid" | "full" | "pip";

const key = (t: TrackReferenceOrPlaceholder) => `${t.participant.identity}:${t.source}`;

export function VideoStage({ tracks, preview, previewName, emptyText, controlsVisible, swapped, onSwap }: Props) {
  const portrait = usePortrait();
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare && isTrackReference(t));
  const cameras = tracks.filter((t) => t.source === Track.Source.Camera);

  const featured = useFeatured(cameras);
  const tile = (t: TrackReferenceOrPlaceholder, compact = false, lift = false, variant: Variant = "grid") => (
    <Tile key={key(t)} trackRef={t} compact={compact} lift={lift} variant={variant} />
  );

  const shell = "flex min-h-0 flex-1 gap-2 p-2";
  // Video starts right at the top. Phones report the status bar as a "safe area" even inside
  // the browser (where the address bar already sits above the page), which left an empty
  // strip; only the small overlays on top keep clear of a notch.
  const pad = { paddingTop: "0.5rem", paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" };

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

  // Two people: the other person fills the screen, you sit in a small corner window,
  // like a phone call. Tap the corner window to swap.
  const mine = cameras.find((c) => c.participant.isLocal);
  const theirs = cameras.find((c) => !c.participant.isLocal);
  if (cameras.length === 2 && mine && theirs) {
    const [main, corner] = swapped ? [mine, theirs] : [theirs, mine];
    return (
      <div className="relative min-h-0 flex-1">
        {tile(main, false, controlsVisible, "full")}
        <button
          type="button"
          aria-label="Swap views"
          onClick={onSwap}
          className={`absolute right-3 z-10 overflow-hidden rounded-[16px] shadow-[0_6px_24px_rgb(38_9_89/0.18)] transition-transform duration-200 ease-[var(--ease-out)] active:scale-95 ${
            portrait ? "aspect-[3/4] w-[28vw] max-w-36" : "aspect-[4/3] h-[30dvh] max-h-36"
          }`}
          style={{
            bottom: "max(0.75rem, env(safe-area-inset-bottom))",
            transform: controlsVisible ? "translateY(calc(-1 * var(--bar-lift)))" : undefined,
          }}
        >
          {tile(corner, true, false, "pip")}
        </button>
      </div>
    );
  }

  // Three or more: bento. The speaker gets the big tile; the tiles keep their elements when
  // they move, so nobody's video blinks when the speaker changes.
  const ordered = [...cameras].sort((a, b) => (a.participant.identity === featured ? -1 : b.participant.identity === featured ? 1 : 0));
  const rects = bento(ordered.length, portrait);
  const place = new Map(ordered.map((c, i) => [key(c), rects[i]!]));
  return (
    <div className="relative min-h-0 flex-1" style={{ ...pad, paddingLeft: "0.25rem", paddingRight: "0.25rem" }}>
      <div className="relative size-full">
        {cameras.map((c) => {
          const r = place.get(key(c))!;
          return (
            <div
              key={key(c)}
              className="absolute p-1"
              style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
            >
              {tile(c, r.w * r.h < 0.2, controlsVisible && r.y + r.h > 0.999)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Who gets the big tile: the person speaking, never yourself. It moves at most every
 * 3 seconds, so a quick "mm-hm" from someone else doesn't make the layout jump.
 */
function useFeatured(cameras: TrackReferenceOrPlaceholder[]): string | undefined {
  const speaking = useSpeakingParticipants();
  const [featured, setFeatured] = useState<string>();
  const since = useRef(0);
  const remote = cameras.filter((c) => !c.participant.isLocal).map((c) => c.participant.identity);
  const speaker = speaking.find((p) => !p.isLocal && remote.includes(p.identity))?.identity;
  const current = featured && remote.includes(featured) ? featured : remote[0];

  useEffect(() => {
    if (!speaker || speaker === current) return;
    const wait = Math.max(0, 3000 - (Date.now() - since.current));
    const t = setTimeout(() => {
      since.current = Date.now();
      setFeatured(speaker);
    }, wait);
    return () => clearTimeout(t);
  }, [speaker, current]);

  return current;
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

function Tile({ trackRef, compact, lift, variant }: { trackRef: TrackReferenceOrPlaceholder; compact: boolean; lift: boolean; variant: Variant }) {
  const p = trackRef.participant;
  const speaking = useIsSpeaking(p);
  const videoMuted = useIsMuted(trackRef);
  const micMuted = useIsMuted({ participant: p, source: Track.Source.Microphone });
  const isScreen = trackRef.source === Track.Source.ScreenShare;
  const paused = useBandwidthPaused(trackRef);
  const showVideo = isTrackReference(trackRef) && !videoMuted && !paused;
  const name = useDisplayName(p);
  const facesYou = useFacesYou();
  const label = isScreen ? `${p.isLocal ? "Your" : `${name}'s`} screen` : p.isLocal ? "You" : name;

  return (
    <div
      className={`group relative size-full overflow-hidden transition-shadow duration-150 ${variant === "full" ? "" : variant === "pip" ? "rounded-[16px]" : "rounded-[20px]"} ${showVideo ? "bg-sunken" : toneFor(p.identity)} ${
        speaking && !isScreen ? "shadow-[inset_0_0_0_2px_var(--color-sun)]" : ""
      }`}
    >
      {showVideo ? (
        <VideoTrack
          trackRef={trackRef}
          className={`size-full ${isScreen ? "object-contain" : "object-cover"} ${p.isLocal && !isScreen && facesYou ? "-scale-x-100" : ""}`}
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
      {/* The corner window needs no label: it is you, or the person you swapped in. */}
      {variant !== "pip" && (
      <span
        className="glass absolute left-2.5 flex max-w-[calc(100%-1.25rem)] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-text transition-transform duration-200 ease-[var(--ease-out)]"
        style={{
          bottom: variant === "full" ? "max(0.625rem, env(safe-area-inset-bottom))" : "0.625rem",
          left: variant === "full" ? "max(0.625rem, env(safe-area-inset-left))" : undefined,
          transform: lift ? "translateY(calc(-1 * var(--bar-lift)))" : undefined,
        }}
      >
        {micMuted && !isScreen && <MicOffIcon className="size-3.5 shrink-0 text-danger" />}
        <span className="truncate">{label}</span>
        {speaking && !isScreen && <Sparks className="shrink-0 text-sun-hover" />}
      </span>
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
