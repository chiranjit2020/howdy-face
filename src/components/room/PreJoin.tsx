"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CamIcon, CamOffIcon, MicIcon, MicOffIcon } from "@/components/ui/icons";
import { describeMediaError } from "@/features/media-devices/errors";
import { usePreviewMedia } from "@/features/media-devices/usePreviewMedia";
import { Brand } from "./Brand";

export interface JoinChoice {
  displayName: string;
  mic: boolean;
  cam: boolean;
}

interface Props {
  isHost: boolean;
  willPublish: boolean;
  busy: boolean;
  error: string | null;
  onJoin: (choice: JoinChoice) => void;
}

export function PreJoin({ isHost, willPublish, busy, error, onJoin }: Props) {
  const media = usePreviewMedia(willPublish);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [name, setName] = useState("");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);

  const hasVideo = !!media.stream?.getVideoTracks().length;
  const hasAudio = !!media.stream?.getAudioTracks().length;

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
    // Release the preview so LiveKit can open the devices (required on many phones).
    media.stop();
    onJoin({ displayName: name, mic: mic && hasAudio, cam: cam && hasVideo });
  }

  return (
    <main className="app-shell flex flex-col">
      <header className="px-6 py-5">
        <Brand />
      </header>
      <form onSubmit={submit} className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-5 px-6 pb-12">
        <h1 className="text-2xl font-bold">{isHost ? "Your room is ready" : "Join the room"}</h1>

        {willPublish && (
          <div className="relative aspect-video overflow-hidden rounded-2xl bg-surface">
            {/* Kept mounted so toggling the camera doesn't lose srcObject. */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`size-full -scale-x-100 object-cover ${hasVideo && cam ? "" : "hidden"}`}
            />
            {!(hasVideo && cam) && (
              <div className="absolute inset-0 grid place-items-center text-sm font-medium text-muted">
                {!media.ready ? "Starting camera…" : hasVideo ? "Camera off" : "No camera"}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-3">
              <Button
                round
                variant={mic && hasAudio ? "secondary" : "danger"}
                aria-label={mic ? "Turn microphone off" : "Turn microphone on"}
                aria-pressed={!mic}
                disabled={!hasAudio}
                onClick={() => setMic((v) => !v)}
              >
                {mic && hasAudio ? <MicIcon /> : <MicOffIcon />}
              </Button>
              <Button
                round
                variant={cam && hasVideo ? "secondary" : "danger"}
                aria-label={cam ? "Turn camera off" : "Turn camera on"}
                aria-pressed={!cam}
                disabled={!hasVideo}
                onClick={() => setCam((v) => !v)}
              >
                {cam && hasVideo ? <CamIcon /> : <CamOffIcon />}
              </Button>
            </div>
          </div>
        )}

        {willPublish && media.ready && (media.camError || media.micError) && (
          <ul className="flex flex-col gap-1 text-sm text-amber-300" role="status">
            {media.camError && <li>{describeMediaError(media.camError, "camera")}</li>}
            {media.micError && media.micError !== media.camError && <li>{describeMediaError(media.micError, "microphone")}</li>}
          </ul>
        )}
        {!willPublish && <p className="text-muted">This is a broadcast. You&apos;ll watch and listen; your camera and microphone stay off.</p>}

        <div className="flex flex-col gap-2">
          <label htmlFor="name" className="text-sm font-semibold">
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
            className="h-12 rounded-lg bg-surface-2 px-3 outline-none ring-brand focus:ring-2"
          />
        </div>

        <Button type="submit" variant="primary" className="h-14 text-lg" disabled={busy || !name.trim() || (willPublish && !media.ready)}>
          {busy ? "Joining…" : "Join room"}
        </Button>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      </form>
    </main>
  );
}
