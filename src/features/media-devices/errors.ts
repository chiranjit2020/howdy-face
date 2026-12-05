export type MediaErrorKind = "denied" | "not-found" | "in-use" | "insecure" | "unsupported" | "unknown";

/** Maps getUserMedia failures to a stable kind the UI can explain. */
export function classifyMediaError(err: unknown): MediaErrorKind {
  const name = (err as { name?: string } | null)?.name ?? "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "not-found";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "in-use";
    case "SecurityError":
      return "insecure";
    case "TypeError":
      return "unsupported";
    default:
      return "unknown";
  }
}

export function describeMediaError(kind: MediaErrorKind, device: "camera" | "microphone"): string {
  switch (kind) {
    case "denied":
      return `${cap(device)} access was blocked. Allow it in your browser's site settings, then reload.`;
    case "not-found":
      return `No ${device} found.`;
    case "in-use":
      return `Your ${device} is being used by another app, or failed to start.`;
    case "insecure":
      return "This page isn't on a secure (https) connection, so the browser blocks devices.";
    case "unsupported":
      return "This browser can't access media devices.";
    default:
      return `Couldn't start your ${device}.`;
  }
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
