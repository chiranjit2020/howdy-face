"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether your own camera faces you. Your self-view is mirrored like a mirror only for
 * the front camera; the back camera shows the world the right way round.
 */
let facesYou = true;
const listeners = new Set<() => void>();

export function setFacesYou(v: boolean) {
  if (v === facesYou) return;
  facesYou = v;
  listeners.forEach((l) => l());
}

export function useFacesYou() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => facesYou,
    () => true,
  );
}
