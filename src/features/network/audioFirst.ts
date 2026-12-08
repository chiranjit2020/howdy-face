/**
 * Audio first on a very weak connection: when your own link stays bad, your camera pauses so
 * the little bandwidth left carries your voice; when it has been good for a while, the camera
 * comes back. Only a pause this logic made is undone by it: a camera you switched off stays off,
 * and switching it back on yourself during a pause wins (and isn't paused again straight away).
 *
 * Pure: the hook calls `step` every second with what it sees and applies the returned action.
 */

export type Link = "good" | "fair" | "bad";

export interface AudioFirstState {
  /** The camera is off because this logic paused it. */
  paused: boolean;
  /** Since when the link has been bad (ms), or null. */
  badSince: number | null;
  /** Since when the link has been good (ms), or null. */
  goodSince: number | null;
  /** No new pause before this time: the person turned the camera back on themselves. */
  quietUntil: number;
}

export type Action = "pause" | "resume" | null;

/** How long the link must stay bad before the camera pauses, and good before it resumes. */
export const PAUSE_AFTER_MS = 8_000;
export const RESUME_AFTER_MS = 15_000;
/** After the person overrides a pause, leave their camera alone this long. */
export const OVERRIDE_QUIET_MS = 120_000;

export const initialAudioFirst: AudioFirstState = { paused: false, badSince: null, goodSince: null, quietUntil: 0 };

export function step(
  s: AudioFirstState,
  link: Link,
  /** Your camera is on and sending right now. */
  camOn: boolean,
  now: number,
): { state: AudioFirstState; action: Action } {
  const badSince = link === "bad" ? (s.badSince ?? now) : null;
  const goodSince = link === "good" ? (s.goodSince ?? now) : null;

  if (s.paused) {
    // They turned the camera back on during the pause: their choice stands.
    if (camOn) return { state: { paused: false, badSince: null, goodSince: null, quietUntil: now + OVERRIDE_QUIET_MS }, action: null };
    if (goodSince !== null && now - goodSince >= RESUME_AFTER_MS) {
      return { state: { ...s, paused: false, badSince: null, goodSince: null }, action: "resume" };
    }
    return { state: { ...s, badSince, goodSince }, action: null };
  }

  if (camOn && badSince !== null && now - badSince >= PAUSE_AFTER_MS && now >= s.quietUntil) {
    return { state: { ...s, paused: true, badSince: null, goodSince: null }, action: "pause" };
  }
  return { state: { ...s, badSince, goodSince }, action: null };
}
