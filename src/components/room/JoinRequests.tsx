"use client";

import type { WaitingGuest } from "./useHostControls";

/**
 * "Asha wants to join" cards for the host, near the top of the call. They stay visible
 * while the controls are hidden, since someone is waiting. At most three show at once.
 */
export function JoinRequests({ requests, onDecide }: { requests: WaitingGuest[]; onDecide: (id: string, admit: boolean) => void }) {
  if (!requests.length) return null;
  const shown = requests.slice(0, 3);
  const more = requests.length - shown.length;
  return (
    <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-2" aria-label="People waiting to join">
      {shown.map((r) => (
        <div key={r.requestId} className="glass appear flex items-center gap-3 rounded-[20px] py-2 pl-4 pr-2 text-sm text-text">
          <p className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{r.name}</span>
            <span className="text-text-2">wants to join</span>
          </p>
          <button type="button" onClick={() => onDecide(r.requestId, false)} className="btn btn-secondary h-9 min-h-0 px-3.5 text-sm">
            Decline
          </button>
          <button type="button" onClick={() => onDecide(r.requestId, true)} className="btn btn-primary h-9 min-h-0 px-3.5 text-sm">
            Admit
          </button>
        </div>
      ))}
      {more > 0 && <p className="glass self-center rounded-full px-3 py-1 text-xs font-medium text-text">+{more} more waiting</p>}
    </div>
  );
}
