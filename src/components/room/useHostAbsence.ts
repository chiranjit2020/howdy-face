"use client";

import { useEffect, useState } from "react";

/**
 * Broadcast viewers: while the host is missing, ask the server to check now and every
 * 30 s. The server decides from its own facts and ends a broadcast whose host has been
 * gone 2 minutes (D7); everyone then sees "This call has ended".
 * Returns true once the host has been seen and is now away, for the "stepped away" note.
 */
export function useHostAbsence(roomId: string, watch: boolean, hostPresent: boolean): boolean {
  const [seen, setSeen] = useState(false);
  if (watch && hostPresent && !seen) setSeen(true);
  const missing = watch && !hostPresent;

  useEffect(() => {
    if (!missing) return;
    const check = () =>
      void fetch(`/api/rooms/${roomId}/host-check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, [missing, roomId]);

  return missing && seen;
}
