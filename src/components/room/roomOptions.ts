import { VideoPreset, VideoPresets, type RoomOptions } from "livekit-client";

/**
 * Weak-network ladder. Each phone sends three sizes; the server forwards to each
 * viewer the largest one their connection can carry, so one slow phone never
 * drags the others down.
 * - Top: 720p at 1.2 Mbps, not the 1.7 Mbps default, so a fair mobile uplink still carries it.
 * - Middle: 360p at 400 kbps, for ordinary 4G.
 * - Bottom: 180p at 15 fps and 100 kbps, which still moves on a single bar.
 * Cameras already drop sharpness before frames when the uplink chokes (the SDK's
 * camera default), and screen shares keep sharpness, so neither is overridden here.
 */
const top = new VideoPreset(1280, 720, 1_200_000, 24);
const mid = new VideoPreset(640, 360, 400_000, 20);
const low = new VideoPreset(320, 180, 100_000, 15);

export const roomOptions: RoomOptions = {
  // Subscribe only to visible tiles, at the size they are rendered.
  adaptiveStream: true,
  // Stop encoding simulcast layers that no subscriber is using.
  dynacast: true,
  videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, facingMode: "user" },
  audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  publishDefaults: {
    simulcast: true,
    videoEncoding: top.encoding,
    videoSimulcastLayers: [low, mid],
    // Keep audio intelligible first: Opus with DTX and RED for loss resilience.
    dtx: true,
    red: true,
  },
};

/**
 * Testing aids, off unless set in your own browser's storage (nothing on the server reads them):
 * - `localStorage["hf:relay"] = "1"` sends all media through LiveKit's TURN relay, as on a
 *   network that blocks direct UDP.
 * - `localStorage["hf:debug"] = "1"` puts the call's Room object on `window.hfRoom`, so a
 *   test can ask LiveKit to simulate a slow connection.
 */
export function testFlag(name: "relay" | "debug"): boolean {
  try {
    return localStorage.getItem(`hf:${name}`) === "1";
  } catch {
    return false; // storage blocked
  }
}
