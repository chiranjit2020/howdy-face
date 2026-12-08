/**
 * Turns raw WebRTC statistics into the few numbers the connection panel shows.
 * Pure functions: the hook feeds them `RTCStatsReport` entries, the tests feed them plain objects.
 * Never reads candidate addresses or ports: only the route type leaves this file.
 */

/** One stats entry, as `RTCStatsReport.values()` yields it. */
export type StatsEntry = { id: string; type: string; timestamp: number } & Record<string, unknown>;

/** Running totals from one sample, kept to turn the next sample into rates. */
export interface Totals {
  at: number;
  sent: number;
  received: number;
}

export type Route = "direct" | "relay" | "unknown";

export interface CallStats {
  /** Round trip to the media server, ms. */
  rttMs: number | null;
  /** Incoming jitter, ms (worst stream). */
  jitterMs: number | null;
  /** Incoming packets lost in the last interval, percent. */
  lossPct: number | null;
  /** Your outgoing packets the server reports lost (worst stream), percent. */
  upLossPct: number | null;
  /** kbit/s over the last interval. */
  upKbps: number | null;
  downKbps: number | null;
  /** Your camera as sent (largest simulcast layer that is actually flowing). */
  sendRes: string | null;
  sendFps: number | null;
  /** The largest picture you are receiving. */
  recvRes: string | null;
  recvFps: number | null;
  route: Route;
  /** udp, tcp or tls (TURN over TLS shows as relay + tls). */
  protocol: string | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Merges several reports (one per track) into one map; the same peer connection repeats its ids. */
export function mergeReports(reports: Iterable<StatsEntry>[]): Map<string, StatsEntry> {
  const all = new Map<string, StatsEntry>();
  for (const r of reports) for (const e of r) all.set(e.id, e);
  return all;
}

/** The candidate pair each transport is actually using. */
function selectedPairs(all: Map<string, StatsEntry>): StatsEntry[] {
  const pairs: StatsEntry[] = [];
  for (const e of all.values()) {
    if (e.type !== "transport") continue;
    const p = typeof e.selectedCandidatePairId === "string" ? all.get(e.selectedCandidatePairId) : undefined;
    if (p) pairs.push(p);
  }
  if (pairs.length) return pairs;
  // Firefox has no transport entry: fall back to the nominated, working pair.
  for (const e of all.values()) {
    if (e.type === "candidate-pair" && e.state === "succeeded" && (e.nominated || e.selected)) pairs.push(e);
  }
  return pairs;
}

export interface Loss {
  lost: number;
  received: number;
}

/**
 * Summarises one moment of the call. `prev` is the previous sample's totals (null on the first),
 * `prevLoss` the previous cumulative packet counts, so loss is "lately", not "since the call began".
 */
export function summarize(
  all: Map<string, StatsEntry>,
  prev: Totals | null,
  prevLoss: Loss | null,
  now: number,
): { stats: CallStats; totals: Totals; loss: Loss } {
  let sent = 0;
  let received = 0;
  let lost = 0;
  let packets = 0;
  let jitter: number | null = null;
  let upLoss: number | null = null;
  let send: { w: number; h: number; fps: number | null } | null = null;
  let recv: { w: number; h: number; fps: number | null } | null = null;

  for (const e of all.values()) {
    if (e.type === "outbound-rtp") {
      sent += num(e.bytesSent) ?? 0;
      const w = num(e.frameWidth);
      const h = num(e.frameHeight);
      // A simulcast layer the server isn't using stops sending frames (dynacast): skip it.
      if (e.kind === "video" && w && h && (num(e.framesPerSecond) ?? 0) > 0 && (!send || w * h > send.w * send.h)) {
        send = { w, h, fps: num(e.framesPerSecond) };
      }
    } else if (e.type === "remote-inbound-rtp") {
      const f = num(e.fractionLost);
      if (f !== null) upLoss = Math.max(upLoss ?? 0, f);
    } else if (e.type === "inbound-rtp") {
      received += num(e.bytesReceived) ?? 0;
      lost += Math.max(0, num(e.packetsLost) ?? 0);
      packets += num(e.packetsReceived) ?? 0;
      const j = num(e.jitter);
      if (j !== null) jitter = Math.max(jitter ?? 0, j);
      const w = num(e.frameWidth);
      const h = num(e.frameHeight);
      if (e.kind === "video" && w && h && (!recv || w * h > recv.w * recv.h)) recv = { w, h, fps: num(e.framesPerSecond) };
    }
  }

  const pairs = selectedPairs(all);
  const rtts = pairs.map((p) => num(p.currentRoundTripTime)).filter((v): v is number => v !== null);
  const local = pairs.map((p) => (typeof p.localCandidateId === "string" ? all.get(p.localCandidateId) : undefined)).filter(Boolean) as StatsEntry[];
  const route: Route = local.length === 0 ? "unknown" : local.some((c) => c.candidateType === "relay") ? "relay" : "direct";
  const relayed = local.find((c) => c.candidateType === "relay");
  const protocol =
    (typeof relayed?.relayProtocol === "string" ? relayed.relayProtocol : null) ??
    (typeof local[0]?.protocol === "string" ? local[0].protocol : null);

  const dt = prev ? (now - prev.at) / 1000 : 0;
  const rate = (bytes: number, before: number) => (prev && dt > 0 ? Math.max(0, Math.round(((bytes - before) * 8) / dt / 1000)) : null);
  const dLost = prevLoss ? lost - prevLoss.lost : lost;
  const dRecv = prevLoss ? packets - prevLoss.received : packets;
  const lossPct = dLost + dRecv > 0 ? Math.round((Math.max(0, dLost) / (Math.max(0, dLost) + Math.max(0, dRecv))) * 1000) / 10 : null;

  return {
    stats: {
      rttMs: rtts.length ? Math.round(Math.max(...rtts) * 1000) : null,
      jitterMs: jitter === null ? null : Math.round(jitter * 1000),
      lossPct,
      upLossPct: upLoss === null ? null : Math.round(upLoss * 1000) / 10,
      upKbps: rate(sent, prev?.sent ?? 0),
      downKbps: rate(received, prev?.received ?? 0),
      sendRes: send ? `${send.w}×${send.h}` : null,
      sendFps: send?.fps === null || send?.fps === undefined ? null : Math.round(send.fps),
      recvRes: recv ? `${recv.w}×${recv.h}` : null,
      recvFps: recv?.fps === null || recv?.fps === undefined ? null : Math.round(recv.fps),
      route,
      protocol,
    },
    totals: { at: now, sent, received },
    loss: { lost, received: packets },
  };
}

/** How your own link is doing, for the audio-first fallback. `quality` is LiveKit's server-side score. */
export function linkOf(quality: "excellent" | "good" | "poor" | "lost" | "unknown", stats: CallStats | null): "good" | "fair" | "bad" {
  if (quality === "lost") return "bad";
  if (quality === "excellent" || quality === "good") return "good";
  if (quality === "poor" && stats && ((stats.upLossPct ?? 0) >= 10 || (stats.lossPct ?? 0) >= 15 || (stats.rttMs ?? 0) >= 700)) return "bad";
  return "fair";
}
