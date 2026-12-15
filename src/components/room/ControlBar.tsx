"use client";

import { useLocalParticipant, useRoomContext } from "@livekit/components-react";
import { Track, type LocalVideoTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CamIcon, CamOffIcon, CheckIcon, FlipIcon, SparkleIcon, DoorIcon, ExpandIcon, LeaveIcon, LinkIcon, MicIcon, MicOffIcon, MoreIcon, PowerIcon, RefreshIcon, ScreenIcon } from "@/components/ui/icons";
import type { Role } from "@/lib/validation";
import { setFacesYou } from "./facing";
import { createTouchUp, touchUpSupported } from "./touch-up";

interface Props {
  roomId: string;
  role: Role;
  hostSecret?: string;
  onNotice: (msg: string) => void;
  onShare: () => Promise<void>;
  /** Host only: the waiting room switch and resetting the invite link. */
  askToJoin: boolean;
  onToggleAskToJoin: () => void;
  onResetInvite: () => Promise<void>;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
}

type Kind = "mic" | "cam" | "screen";

export function ControlBar({ roomId, role, hostSecret, onNotice, onShare, askToJoin, onToggleAskToJoin, onResetInvite, menuOpen, setMenuOpen }: Props) {
  const room = useRoomContext();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled, cameraTrack } = useLocalParticipant();
  // Optimistic state: a toggle flips the instant it is pressed and only flips back if the device refuses.
  const [pending, setPending] = useState<Partial<Record<Kind, boolean>>>({});
  // A menu action that needs a second tap: ending the call, or resetting the link.
  const [confirm, setConfirm] = useState<null | "end" | "reset">(null);
  const [ending, setEnding] = useState(false);
  const [caps, setCaps] = useState({ screen: false, fullscreen: false, touchUp: false });
  // Touch up (background blur and a light grade): off at the start of every call.
  const [touchUp, setTouchUp] = useState(false);
  const [cameras, setCameras] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const publishes = role !== "viewer";

  const micOn = pending.mic ?? isMicrophoneEnabled;
  const camOn = pending.cam ?? isCameraEnabled;
  const screenOn = pending.screen ?? isScreenShareEnabled;

  useEffect(() => {
    // Feature detection after mount (iOS Safari has no getDisplayMedia or element fullscreen).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability probe
    setCaps({
      screen: typeof navigator.mediaDevices?.getDisplayMedia === "function",
      fullscreen: !!document.fullscreenEnabled,
      touchUp: touchUpSupported(),
    });
  }, []);

  // Keep the camera's processor in step with the switch, also when the camera is turned off and on.
  const camTrack = cameraTrack?.track as LocalVideoTrack | undefined;
  useEffect(() => {
    if (!camTrack) return;
    const applied = camTrack.getProcessor()?.name === "touch-up";
    if (touchUp === applied) return;
    const change = touchUp ? createTouchUp().then((p) => camTrack.setProcessor(p)) : camTrack.stopProcessor();
    change.catch(() => {
      setTouchUp(false);
      onNotice("Touch up isn't available on this device");
    });
  }, [touchUp, camTrack, onNotice]);

  // How many cameras there are, looked up when the menu opens (names need the permission given at join).
  useEffect(() => {
    if (!menuOpen || !publishes) return;
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((d) => setCameras(d.filter((x) => x.kind === "videoinput").length))
      .catch(() => {});
  }, [menuOpen, publishes]);

  // Close the menu on an outside tap or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirm(null);
      }
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [menuOpen, setMenuOpen]);

  async function toggle(kind: Kind) {
    const next = !(kind === "mic" ? micOn : kind === "cam" ? camOn : screenOn);
    setPending((p) => ({ ...p, [kind]: next }));
    try {
      if (kind === "mic") await localParticipant.setMicrophoneEnabled(next);
      if (kind === "cam") await localParticipant.setCameraEnabled(next);
      if (kind === "screen") await localParticipant.setScreenShareEnabled(next, { audio: true });
    } catch (e) {
      const name = (e as Error).name;
      if (!(kind === "screen" && name === "NotAllowedError")) {
        onNotice(
          name === "NotAllowedError"
            ? "Permission blocked. Allow it in your browser's site settings"
            : `Couldn't ${kind === "screen" ? "share your screen" : `turn the ${kind === "mic" ? "microphone" : "camera"} on`}`,
        );
      }
    } finally {
      setPending((p) => ({ ...p, [kind]: undefined }));
    }
  }

  /**
   * Front ↔ back on phones (by facing). Elsewhere, the next camera in the list. LiveKit keeps
   * the new choice, so it is also the camera reopened after the app was in the background.
   */
  async function switchCamera() {
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track as LocalVideoTrack | undefined;
    if (!track) return onNotice("Turn your camera on first");
    const now = track.mediaStreamTrack.getSettings();
    try {
      if (now.facingMode) {
        await track.restartTrack({ facingMode: now.facingMode === "environment" ? "user" : "environment" });
      } else {
        const ids = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput").map((d) => d.deviceId);
        const next = ids[(ids.indexOf(now.deviceId ?? "") + 1) % ids.length];
        await track.restartTrack({ deviceId: { exact: next } });
      }
      setFacesYou(track.mediaStreamTrack.getSettings().facingMode !== "environment");
    } catch {
      onNotice("Couldn't switch camera");
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      onNotice("Full screen isn't available here");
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
      setConfirm(null);
      onNotice("Couldn't end the call. Try again");
    }
    // On success LiveKit disconnects everyone with ROOM_DELETED, which shows the ended screen.
  }

  const run = (fn: () => unknown) => () => {
    setMenuOpen(false);
    void fn();
  };

  return (
    <div
      className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-4"
      style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
    >
      <div ref={menuRef} className="relative">
        {menuOpen && (
          <div role="menu" className="glass appear absolute bottom-full left-1/2 mb-2 w-64 -translate-x-1/2 rounded-[20px] p-1.5 text-sm font-medium text-text">
            {confirm === "end" ? (
              <div className="flex flex-col gap-2 p-2">
                <p className="px-1 pb-1">End the call for everyone?</p>
                <Button variant="danger" className="h-10" onClick={() => void endForAll()} aria-busy={ending}>
                  End for everyone
                </Button>
                <Button variant="secondary" className="h-10" onClick={() => setConfirm(null)}>
                  Cancel
                </Button>
              </div>
            ) : confirm === "reset" ? (
              <div className="flex flex-col gap-2 p-2">
                <p className="px-1">Reset the invite link?</p>
                <p className="px-1 pb-1 text-xs font-normal text-text-2">The old link stops working. People already here stay.</p>
                <Button
                  variant="primary"
                  className="h-10"
                  onClick={() => {
                    setConfirm(null);
                    setMenuOpen(false);
                    void onResetInvite();
                  }}
                >
                  Reset link
                </Button>
                <Button variant="secondary" className="h-10" onClick={() => setConfirm(null)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <>
                <MenuItem icon={<LinkIcon className="size-5" />} label="Invite people" onClick={run(onShare)} />
                {publishes && caps.screen && (
                  <MenuItem icon={<ScreenIcon className="size-5" />} label={screenOn ? "Stop sharing screen" : "Share screen"} onClick={run(() => toggle("screen"))} />
                )}
                {publishes && camOn && cameras > 1 && (
                  <MenuItem icon={<FlipIcon className="size-5" />} label="Switch camera" onClick={run(switchCamera)} />
                )}
                {publishes && camOn && caps.touchUp && (
                  <MenuItem icon={<SparkleIcon className="size-5" />} label="Touch up" checked={touchUp} onClick={() => setTouchUp(!touchUp)} />
                )}
                {caps.fullscreen && <MenuItem icon={<ExpandIcon className="size-5" />} label="Full screen" onClick={run(toggleFullscreen)} />}
                {role === "host" && (
                  <>
                    <div className="mx-3 my-1 h-px bg-line" />
                    <MenuItem
                      icon={<DoorIcon className="size-5" />}
                      label="Ask before people join"
                      checked={askToJoin}
                      onClick={onToggleAskToJoin}
                    />
                    <MenuItem icon={<RefreshIcon className="size-5" />} label="Reset invite link" onClick={() => setConfirm("reset")} />
                    <div className="mx-3 my-1 h-px bg-line" />
                    <MenuItem icon={<PowerIcon className="size-5" />} label="End call for everyone" danger onClick={() => setConfirm("end")} />
                  </>
                )}
              </>
            )}
          </div>
        )}

        <div className="glass flex items-center gap-1 rounded-full p-1.5">
          {publishes && (
            <>
              <Button
                round
                variant="ghost"
                className={`${micOn ? "" : "!text-danger"}`}
                aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
                onClick={() => void toggle("mic")}
              >
                {micOn ? <MicIcon /> : <MicOffIcon />}
              </Button>
              <Button
                round
                variant="ghost"
                className={`${camOn ? "" : "!text-danger"}`}
                aria-label={camOn ? "Turn camera off" : "Turn camera on"}
                onClick={() => void toggle("cam")}
              >
                {camOn ? <CamIcon /> : <CamOffIcon />}
              </Button>
            </>
          )}
          <Button
            round
            variant="ghost"
            aria-label="More"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen(!menuOpen);
              setConfirm(null);
            }}
          >
            <MoreIcon />
          </Button>
          <Button round variant="danger" className="ml-1" aria-label="Leave call" onClick={() => void room.disconnect()}>
            <LeaveIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  danger = false,
  checked,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  /** Makes it a switch: a check shows while it is on. */
  checked?: boolean;
}) {
  const isSwitch = checked !== undefined;
  return (
    <button
      type="button"
      role={isSwitch ? "menuitemcheckbox" : "menuitem"}
      aria-checked={isSwitch ? checked : undefined}
      onClick={onClick}
      className={`flex h-11 w-full items-center gap-3 rounded-[14px] px-3 text-left transition-colors duration-100 hover:bg-white/80 active:bg-white ${danger ? "text-danger" : ""}`}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {isSwitch && <CheckIcon className={`size-5 text-sky-ink transition-opacity duration-100 ${checked ? "opacity-100" : "opacity-0"}`} />}
    </button>
  );
}
