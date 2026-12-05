import { VideoPresets, type RoomOptions } from "livekit-client";

export const roomOptions: RoomOptions = {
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
