"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { classifyMediaError, type MediaErrorKind } from "./errors";

/**
 * Camera and microphone settings, shared with the call: LiveKit reopens the devices with
 * these when a phone has stopped them in the background.
 */
export const CAMERA_CONSTRAINTS: MediaTrackConstraints = { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };
export const MIC_CONSTRAINTS: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

export interface PreviewState {
  stream: MediaStream | null;
  camError: MediaErrorKind | null;
  micError: MediaErrorKind | null;
  ready: boolean;
}

/**
 * Requests camera and microphone separately, so a missing or blocked camera
 * still lets someone join with audio (and vice versa). The same tracks are later
 * published into the call, so joining never reopens the devices.
 */
export function usePreviewMedia(enabled: boolean) {
  const [state, setState] = useState<PreviewState>({ stream: null, camError: null, micError: null, ready: false });
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        const kind: MediaErrorKind = window.isSecureContext ? "unsupported" : "insecure";
        setState({ stream: null, camError: kind, micError: kind, ready: true });
        return;
      }
      const stream = new MediaStream();
      let camError: MediaErrorKind | null = null;
      let micError: MediaErrorKind | null = null;
      try {
        const v = await navigator.mediaDevices.getUserMedia({ video: CAMERA_CONSTRAINTS });
        v.getTracks().forEach((t) => stream.addTrack(t));
      } catch (e) {
        camError = classifyMediaError(e);
      }
      try {
        const a = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS });
        a.getTracks().forEach((t) => stream.addTrack(t));
      } catch (e) {
        micError = classifyMediaError(e);
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setState({ stream, camError, micError, ready: true });
    })();
    return () => {
      cancelled = true;
      stop();
      // Forget the stopped stream, so a later rejoin waits for fresh devices.
      setState({ stream: null, camError: null, micError: null, ready: false });
    };
  }, [enabled, stop]);

  // When nothing will be published there is nothing to wait for.
  return { ...state, ready: enabled ? state.ready : true, stop };
}
