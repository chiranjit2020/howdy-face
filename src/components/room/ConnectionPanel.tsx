"use client";

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import type { CallStats } from "@/features/network/stats";

interface Props {
  /** The status word or the call time, with its dot: the button that opens the panel. */
  children: ReactNode;
  className: string;
  label: string;
  stats: CallStats | null;
  quality: string;
  reconnects: number;
  /** Media and in-call messages are end-to-end encrypted. */
  encrypted: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}

const dash = "–";
const ms = (v: number | null) => (v === null ? dash : `${v} ms`);
const kbps = (v: number | null) => (v === null ? dash : v >= 1000 ? `${(v / 1000).toFixed(1)} Mbps` : `${v} kbps`);
const pct = (v: number | null) => (v === null ? dash : `${v}%`);
const video = (res: string | null, fps: number | null) => (res ? `${res}${fps ? ` · ${fps} fps` : ""}` : "No video");

const qualityWord: Record<string, string> = { excellent: "Excellent", good: "Good", poor: "Weak", lost: "Lost", unknown: "Checking…" };

/**
 * Tap the status in the corner to see how the connection is doing: the numbers behind
 * "Weak connection", for when someone asks "can you hear me?". Route types only, never addresses.
 */
export function ConnectionPanel({ children, className, label, stats, quality, reconnects, encrypted, open, setOpen }: Props) {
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

  const route =
    !stats || stats.route === "unknown"
      ? dash
      : `${stats.route === "relay" ? "Relayed" : "Direct"}${stats.protocol ? ` (${stats.protocol.toUpperCase()})` : ""}`;

  // [label, value, optional quiet second line]
  const rows: [string, string, string?][] = [
    ["Signal", qualityWord[quality] ?? dash],
    ["Round trip", ms(stats?.rttMs ?? null)],
    ["Packet loss", `${pct(stats?.lossPct ?? null)} in · ${pct(stats?.upLossPct ?? null)} out`],
    ["Jitter", ms(stats?.jitterMs ?? null)],
    ["Sending", kbps(stats?.upKbps ?? null), video(stats?.sendRes ?? null, stats?.sendFps ?? null)],
    ["Receiving", kbps(stats?.downKbps ?? null), video(stats?.recvRes ?? null, stats?.recvFps ?? null)],
    ["Route", route],
    ["Reconnects", String(reconnects)],
    ["Encryption", encrypted ? "End-to-end" : "In transit"],
  ];

  return (
    <div ref={ref} className="pointer-events-auto relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
        className={`${className} rounded-full transition-transform duration-100 active:scale-95`}
      >
        {children}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Connection details"
          className="glass appear absolute left-0 top-full mt-2 w-72 rounded-[20px] px-4 py-3 text-sm text-text"
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            {rows.map(([k, v, sub]) => (
              <div key={k} className="contents">
                <dt className="text-text-2">{k}</dt>
                <dd className="text-right font-medium tabular-nums" data-stat={k}>
                  {v}
                  {sub && <span className="block text-xs font-normal text-text-2">{sub}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
