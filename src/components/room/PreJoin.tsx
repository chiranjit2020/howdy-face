"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CamIcon, CamOffIcon, MicIcon, MicOffIcon } from "@/components/ui/icons";
import { describeMediaError } from "@/features/media-devices/errors";
import type { PreviewState } from "@/features/media-devices/usePreviewMedia";
import { TopBar } from "./Brand";
import { initials, toneFor } from "./people";

export interface JoinChoice {
  displayName: string;
  mic: boolean;
  cam: boolean;
  /** The preview's own camera and microphone, published as they are when the call connects. */
  stream: MediaStream | null;
}

interface Props {
  isHost: boolean;
  willPublish: boolean;
  media: PreviewState;
  busy: boolean;
  error: string | null;
  onJoin: (choice: JoinChoice) => void;
}

// Remembered on this device only (never sent anywhere but the join request), so rejoining is one tap.
const NAME_KEY = "howdyface:name";

export function PreJoin({ isHost, willPublish, media, busy, error, onJoin }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [name, setName] = useState("");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);

  const hasVideo = !!media.stream?.getVideoTracks().length;
  const hasAudio = !!media.stream?.getAudioTracks().length;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only storage
    setName(localStorage.getItem(NAME_KEY) ?? "");
  }, []);

  useEffect(() => {
    if (videoRef.current && media.stream) videoRef.current.srcObject = media.stream;
  }, [media.stream]);

  useEffect(() => {
    media.stream?.getVideoTracks().forEach((t) => (t.enabled = cam));
  }, [cam, media.stream]);

  useEffect(() => {
    media.stream?.getAudioTracks().forEach((t) => (t.enabled = mic));
  }, [mic, media.stream]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const displayName = name.trim();
    localStorage.setItem(NAME_KEY, displayName);
    onJoin({ displayName, mic: mic && hasAudio, cam: cam && hasVideo, stream: media.stream });
  }

  const showVideo = hasVideo && cam;

  return (
    <main className="app-shell flex flex-col bg-page">
      <TopBar />
      <form
        onSubmit={submit}
        className="appear mx-auto grid w-full max-w-5xl flex-1 content-center items-center gap-8 px-5 py-8 lg:grid-cols-[1.4fr_1fr] lg:gap-12"
      >
        {willPublish ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-[24px] bg-sunken sm:aspect-video">
            {/* Kept mounted so toggling the camera doesn't lose srcObject. */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`size-full -scale-x-100 object-cover ${showVideo ? "" : "hidden"}`}
            />
            {!showVideo && (
              <div className={`absolute inset-0 grid place-items-center ${toneFor(name || "you")}`}>
                <div className="flex flex-col items-center gap-3">
                  <span className="grid size-24 place-items-center rounded-full bg-white/70 font-display text-4xl font-semibold text-text">
                    {initials(name) || "·"}
                  </span>
                  <span className="text-sm font-medium text-text-2">
                    {!media.ready ? "Starting camera" : hasVideo ? "Camera is off" : "No camera"}
                  </span>
                </div>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
              <Toggle on={mic && hasAudio} disabled={!hasAudio} label={mic ? "Turn microphone off" : "Turn microphone on"} onClick={() => setMic((v) => !v)}>
                {mic && hasAudio ? <MicIcon /> : <MicOffIcon />}
              </Toggle>
              <Toggle on={cam && hasVideo} disabled={!hasVideo} label={cam ? "Turn camera off" : "Turn camera on"} onClick={() => setCam((v) => !v)}>
                {cam && hasVideo ? <CamIcon /> : <CamOffIcon />}
              </Toggle>
            </div>
          </div>
        ) : (
          <div className="grid aspect-video place-items-center rounded-[24px] bg-sky-soft p-8 text-center text-text-2">
            This is a broadcast. You&apos;ll watch and listen; your camera and microphone stay off
          </div>
        )}

        <div className="flex flex-col gap-5">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">{isHost ? "Your call is ready" : "Ready to join?"}</h1>
            <p className="mt-2 text-text-2">
              {isHost ? "Check your camera, then go in. The invite link is inside the call" : "Others will see the name you type"}
            </p>
          </div>

          {willPublish && media.ready && (media.camError || media.micError) && (
            <ul className="flex flex-col gap-1 text-sm text-danger" role="status">
              {media.camError && <li>{describeMediaError(media.camError, "camera")}</li>}
              {media.micError && media.micError !== media.camError && <li>{describeMediaError(media.micError, "microphone")}</li>}
            </ul>
          )}

          <div className="flex flex-col gap-2">
            <label htmlFor="name" className="text-sm font-medium text-text-2">
              Your name
            </label>
            <input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              required
              autoComplete="nickname"
              placeholder="How others will see you"
              className="h-12 rounded-full bg-surface px-5 text-base shadow-[inset_0_0_0_1px_var(--color-line)] outline-none transition-shadow duration-100 placeholder:text-muted focus:shadow-[inset_0_0_0_2px_var(--color-sky-ink)]"
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            className="h-12 text-base"
            aria-busy={busy}
            disabled={!name.trim() || (willPublish && !media.ready)}
          >
            Join now
          </Button>
          <p className="text-center text-xs text-muted">
            {willPublish && <span className="mb-1 block">We never record, but others could record their own screen</span>}
            By joining, you agree to the{" "}
            <Link href="/terms" target="_blank" className="font-semibold text-sky-ink underline-offset-4 hover:underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" className="font-semibold text-sky-ink underline-offset-4 hover:underline">
              Privacy Policy
            </Link>
          </p>
          {error && (
            <p role="alert" className="appear text-sm font-medium text-danger">
              {error}
            </p>
          )}
        </div>
      </form>
    </main>
  );
}

function Toggle({ on, disabled, label, onClick, children }: { on: boolean; disabled: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      round
      variant="glass"
      aria-label={label}
      aria-pressed={!on}
      disabled={disabled}
      onClick={onClick}
      // Off reads as a quiet crimson icon, not an alarming red disc.
      className={on ? "" : "!bg-white !text-danger"}
    >
      {children}
    </Button>
  );
}
