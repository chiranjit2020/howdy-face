"use client";

import { useIsMuted, useIsSpeaking } from "@livekit/components-react";
import { Track, type Participant } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { MicOffIcon, UsersIcon } from "@/components/ui/icons";
import type { Role } from "@/lib/validation";
import { useDisplayName } from "./names";
import { initials, toneFor } from "./people";

interface Props {
  participants: Participant[];
  roleOf: (p: Participant) => Role | undefined;
  /** Host only: remove someone. Absent for everyone else. */
  onRemove?: (identity: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}

/**
 * The "N people" pill, and the list it opens: who is here, who is the host, who is muted.
 * The host removes people from here. Broadcast viewers are counted, not listed: they
 * cannot announce a name, and a list of "Viewer" rows says nothing.
 */
export function PeoplePanel({ participants, roleOf, onRemove, open, setOpen }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open, setOpen]);

  const viewers = participants.filter((p) => roleOf(p) === "viewer").length;
  // You first, then the host, then everyone else in the order they arrived.
  const listed = participants
    .filter((p) => roleOf(p) !== "viewer")
    .sort((a, b) => rank(a) - rank(b) || (a.joinedAt?.getTime() ?? 0) - (b.joinedAt?.getTime() ?? 0));
  function rank(p: Participant) {
    return p.isLocal ? 0 : roleOf(p) === "host" ? 1 : 2;
  }
  const count = participants.length;
  const label = `${count} ${count === 1 ? "person" : "people"}`;

  return (
    <div ref={ref} className="pointer-events-auto relative ml-auto">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
        className={`glass flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium tabular-nums text-text transition-transform duration-100 active:scale-95 ${open ? "bg-white" : ""}`}
      >
        <UsersIcon className="size-[18px]" />
        {count}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="People in this call"
          className="glass appear absolute right-0 top-full mt-2 flex max-h-[60dvh] w-72 flex-col overflow-y-auto rounded-[20px] p-1.5 text-sm text-text"
        >
          <ul className="flex flex-col">
            {listed.map((p) => (
              <Person key={p.identity} p={p} isHost={roleOf(p) === "host"} onRemove={onRemove && !p.isLocal && roleOf(p) !== "host" ? () => onRemove(p.identity) : undefined} />
            ))}
          </ul>
          {viewers > 0 && (
            <p className="px-3 pb-2 pt-1.5 text-text-2">
              {viewers} {viewers === 1 ? "person" : "people"} watching
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Person({ p, isHost, onRemove }: { p: Participant; isHost: boolean; onRemove?: () => void }) {
  const name = useDisplayName(p);
  const speaking = useIsSpeaking(p);
  const micMuted = useIsMuted({ participant: p, source: Track.Source.Microphone });
  // Removing takes a second tap, so a stray touch never throws someone out.
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  return (
    <li className="flex h-12 items-center gap-3 rounded-[14px] px-2">
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full font-display text-xs font-semibold transition-shadow duration-150 ${toneFor(p.identity)} ${
          speaking ? "shadow-[0_0_0_2px_var(--color-sun)]" : ""
        }`}
        aria-hidden
      >
        {initials(name) || "·"}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">
        {name}
        {p.isLocal && <span className="font-normal text-text-2"> (you)</span>}
      </span>
      {isHost && <span className="text-xs font-medium text-sky-ink">Host</span>}
      {micMuted && (
        <>
          <MicOffIcon className="size-4 shrink-0 text-text-2" />
          <span className="sr-only">muted</span>
        </>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={() => (confirm ? onRemove() : setConfirm(true))}
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-100 ${
            confirm ? "bg-danger text-white" : "text-danger hover:bg-white/80"
          }`}
        >
          {confirm ? "Remove?" : "Remove"}
        </button>
      )}
    </li>
  );
}
