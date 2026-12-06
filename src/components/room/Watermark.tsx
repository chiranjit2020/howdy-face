/**
 * Your own name, faint and slanted, repeated across the call. Websites cannot stop screen
 * recording (only the phone or computer decides that), so this is a deterrent: a recording
 * or screenshot shows whose screen it came from. The name never leaves this device; it is
 * the one you typed on the join page.
 */
export function Watermark({ name }: { name: string }) {
  const rows = Array.from({ length: 14 });
  const cols = Array.from({ length: 6 });
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[11] select-none overflow-hidden">
      <div className="absolute left-1/2 top-1/2 flex w-[220vmax] -translate-x-1/2 -translate-y-1/2 -rotate-[24deg] flex-col gap-[9vmax]">
        {rows.map((_, r) => (
          <div key={r} className="flex justify-around whitespace-nowrap" style={{ transform: `translateX(${r % 2 ? "6vmax" : "-6vmax"})` }}>
            {cols.map((_, c) => (
              <span
                key={c}
                className="text-sm font-semibold tracking-wide text-white/[0.16] [text-shadow:0_1px_1px_rgb(0_0_0/0.12)]"
              >
                {name}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
