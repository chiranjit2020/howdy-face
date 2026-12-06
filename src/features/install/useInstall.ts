"use client";

import { useSyncExternalStore } from "react";

/**
 * "Add HowdyFace to your home screen", offered after a call. Android and desktop Chrome
 * fire beforeinstallprompt, which lets us show the browser's own install dialog from our
 * button. iPhones have no such event, so there we can only say where Safari keeps it.
 */
type InstallEvent = Event & { prompt: () => Promise<void> };

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // no mini-infobar mid-call; we offer it at a calm moment instead
    deferred = e as InstallEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function installed() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** "prompt": we can open the install dialog. "ios": show the Share-sheet hint. null: nothing to offer. */
function offer(): "prompt" | "ios" | null {
  if (installed()) return null;
  if (deferred) return "prompt";
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios ? "ios" : null;
}

export function useInstall() {
  const kind = useSyncExternalStore(subscribe, offer, () => null);
  async function install() {
    const e = deferred;
    if (!e) return;
    deferred = null;
    notify();
    await e.prompt().catch(() => {});
  }
  return { kind, install };
}
