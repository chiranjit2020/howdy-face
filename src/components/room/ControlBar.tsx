"use client";

import { useLocalParticipant, useRoomContext } from "@livekit/components-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CamIcon, CamOffIcon, ExpandIcon, LeaveIcon, LinkIcon, MicIcon, MicOffIcon, ScreenIcon } from "@/components/ui/icons";
import type { Role } from "@/lib/validation";

interface Props {
  roomId: string;
  role: Role;
  hostSecret?: string;
  onNotice: (msg: string) => void;
}

export function ControlBar({ roomId, role, hostSecret, onNotice }: Props) {
  const room = useRoomContext();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [caps, setCaps] = useState({ screen: false, fullscreen: false });
  const publishes = role !== "viewer";

  useEffect(() => {
    // Feature detection after mount (iOS Safari has no getDisplayMedia or element fullscreen).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability probe
    setCaps({
      screen: typeof navigator.mediaDevices?.getDisplayMedia === "function",
      fullscreen: !!document.fullscreenEnabled,
    });
  }, []);

  async function toggle(kind: "mic" | "cam" | "screen") {
    try {
      if (kind === "mic") await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      if (kind === "cam") await localParticipant.setCameraEnabled(!isCameraEnabled);
      if (kind === "screen") await localParticipant.setScreenShareEnabled(!isScreenShareEnabled, { audio: true });
    } catch (e) {
      const name = (e as Error).name;
      if (kind === "screen" && name === "NotAllowedError") return; // user cancelled the picker
      onNotice(
        name === "NotAllowedError"
          ? "Permission blocked. Allow it in your browser's site settings."
          : `Couldn't ${kind === "screen" ? "share your screen" : `turn the ${kind === "mic" ? "microphone" : "camera"} on`}.`,
      );
    }
  }

  async function share() {
    const url = window.location.href; // the address bar only ever holds the guest invite
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: "Join my Howdy Face room", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      onNotice("Invite link copied");
    } catch (e) {
      if ((e as Error).name !== "AbortError") onNotice("Couldn't copy. Copy the address bar instead.");
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      onNotice("Full screen isn't available here.");
    }
  }

  async function endForAll() {
    if (!hostSecret) return;
    setEnding(true);
    const res = await fetch(`/api/rooms/${roomId}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hostSecret }),
    }).catch(() => null);
    if (!res?.ok) {
      setEnding(false);
      setConfirmEnd(false);
      onNotice("Couldn't end the room. Try again.");
    }
    // On success LiveKit disconnects everyone with ROOM_DELETED, which shows the ended screen.
  }

  return (
    <div
      className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-3 px-3 pt-10"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))", background: "linear-gradient(transparent, rgb(0 0 0 / .6))" }}
    >
      {confirmEnd && (
        <div role="dialog" aria-label="End room for everyone?" className="flex flex-wrap items-center justify-center gap-3 rounded-2xl bg-surface-2 p-3 text-sm font-semibold shadow-xl">
          <span>End the room for everyone?</span>
          <Button variant="danger" onClick={endForAll} disabled={ending}>
            {ending ? "Ending…" : "End for all"}
          </Button>
          <Button variant="secondary" onClick={() => setConfirmEnd(false)} disabled={ending}>
            Cancel
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
        {publishes && (
          <>
            <Button
              round
              variant={isMicrophoneEnabled ? "secondary" : "danger"}
              aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
              onClick={() => toggle("mic")}
            >
              {isMicrophoneEnabled ? <MicIcon /> : <MicOffIcon />}
            </Button>
            <Button
              round
              variant={isCameraEnabled ? "secondary" : "danger"}
              aria-label={isCameraEnabled ? "Turn camera off" : "Turn camera on"}
              onClick={() => toggle("cam")}
            >
              {isCameraEnabled ? <CamIcon /> : <CamOffIcon />}
            </Button>
            {caps.screen && (
              <Button
                round
                variant="secondary"
                aria-pressed={isScreenShareEnabled}
                aria-label={isScreenShareEnabled ? "Stop sharing screen" : "Share screen"}
                onClick={() => toggle("screen")}
              >
                <ScreenIcon />
              </Button>
            )}
          </>
        )}
        <Button round variant="secondary" aria-label="Share invite link" onClick={share}>
          <LinkIcon />
        </Button>
        {caps.fullscreen && (
          <Button round variant="secondary" aria-label="Toggle full screen" onClick={toggleFullscreen}>
            <ExpandIcon />
          </Button>
        )}
        <Button variant="secondary" className="h-[3.25rem] rounded-full px-4" aria-label="Leave call" onClick={() => room.disconnect()}>
          <LeaveIcon />
          <span className="hidden sm:inline">Leave</span>
        </Button>
        {role === "host" && (
          <Button variant="danger" className="h-[3.25rem] rounded-full px-4" onClick={() => setConfirmEnd(true)}>
            End
          </Button>
        )}
      </div>
    </div>
  );
}
