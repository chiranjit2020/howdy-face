"use client";

import { useInstall } from "@/features/install/useInstall";

/** A quiet line under the status screen's actions; nothing at all when there is nothing to offer. */
export function InstallOffer() {
  const { kind, install } = useInstall();
  if (kind === "prompt")
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="appear mt-10 rounded-full px-4 py-2 text-sm font-medium text-white/85 underline decoration-white/40 underline-offset-4 transition-colors duration-100 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
      >
        Add HowdyFace to your home screen
      </button>
    );
  if (kind === "ios")
    return (
      <p className="appear mt-10 text-balance text-sm text-white/75">
        To find HowdyFace again, tap Share, then Add to Home Screen
      </p>
    );
  return null;
}
