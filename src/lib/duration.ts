/** Call length as a phone shows it: "0:42", "12:05", "1:02:09". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * When the call began: the moment a second person arrived. Join times come from the
 * server, so everyone in the call counts from the same instant. Null while someone is alone.
 */
export function callStart(joinedAt: (Date | undefined)[]): number | null {
  const times = joinedAt
    .map((d) => d?.getTime())
    .filter((t): t is number => typeof t === "number" && t > 0)
    .sort((a, b) => a - b);
  return times.length >= 2 ? times[1]! : null;
}
