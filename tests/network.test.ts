import { describe, expect, it } from "vitest";
import { initialAudioFirst, OVERRIDE_QUIET_MS, PAUSE_AFTER_MS, RESUME_AFTER_MS, step, type AudioFirstState, type Link } from "@/features/network/audioFirst";
import { linkOf, mergeReports, summarize, type CallStats, type StatsEntry } from "@/features/network/stats";

const e = (id: string, type: string, rest: Record<string, unknown> = {}): StatsEntry => ({ id, type, timestamp: 0, ...rest });

function report(o: { sent: number; recv: number; lost: number; pkts: number; relay?: boolean }) {
  return [
    e("T1", "transport", { selectedCandidatePairId: "CP1" }),
    e("CP1", "candidate-pair", { localCandidateId: "L1", currentRoundTripTime: 0.048, state: "succeeded", nominated: true }),
    e("L1", "local-candidate", o.relay ? { candidateType: "relay", protocol: "udp", relayProtocol: "tls", address: "10.0.0.5" } : { candidateType: "srflx", protocol: "udp", address: "1.2.3.4" }),
    e("OV-high", "outbound-rtp", { kind: "video", bytesSent: o.sent, frameWidth: 1280, frameHeight: 720, framesPerSecond: 0 }),
    e("OV-mid", "outbound-rtp", { kind: "video", bytesSent: 0, frameWidth: 640, frameHeight: 360, framesPerSecond: 20 }),
    e("RI", "remote-inbound-rtp", { kind: "video", fractionLost: 0.02 }),
    e("IV", "inbound-rtp", { kind: "video", bytesReceived: o.recv, packetsLost: o.lost, packetsReceived: o.pkts, jitter: 0.004, frameWidth: 640, frameHeight: 360, framesPerSecond: 19.6 }),
  ];
}

describe("connection statistics", () => {
  it("turns two samples into rates, sizes, loss lately and the route type", () => {
    const first = summarize(mergeReports([report({ sent: 0, recv: 0, lost: 0, pkts: 0 })]), null, null, 1000);
    expect(first.stats.upKbps).toBeNull(); // no rate from a single sample
    const second = summarize(mergeReports([report({ sent: 250_000, recv: 125_000, lost: 10, pkts: 190 })]), first.totals, first.loss, 3000);
    expect(second.stats).toMatchObject<Partial<CallStats>>({
      upKbps: 1000, // 250 kB in 2 s
      downKbps: 500,
      rttMs: 48,
      jitterMs: 4,
      lossPct: 5, // 10 of 200 lately
      upLossPct: 2,
      // The 720p layer isn't flowing (dynacast paused it), so the 360p one is what's sent.
      sendRes: "640×360",
      sendFps: 20,
      recvRes: "640×360",
      recvFps: 20,
      route: "direct",
      protocol: "udp",
    });
  });

  it("reports a TURN relay and its transport, and never an address", () => {
    const { stats } = summarize(mergeReports([report({ sent: 1, recv: 1, lost: 0, pkts: 1, relay: true })]), null, null, 0);
    expect(stats.route).toBe("relay");
    expect(stats.protocol).toBe("tls");
    expect(JSON.stringify(stats)).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });

  it("merges one report per track without counting a shared connection twice", () => {
    const r = report({ sent: 100, recv: 100, lost: 0, pkts: 10 });
    const once = summarize(mergeReports([r]), null, null, 0).totals;
    const twice = summarize(mergeReports([r, r]), null, null, 0).totals;
    expect(twice).toEqual(once);
  });

  it("knows nothing before media flows", () => {
    const { stats } = summarize(new Map(), null, null, 0);
    expect(stats).toMatchObject({ rttMs: null, lossPct: null, sendRes: null, route: "unknown" });
  });

  it("calls a link bad only when LiveKit says lost, or weak with real loss or delay", () => {
    const s = (o: Partial<CallStats>) => ({ ...summarize(new Map(), null, null, 0).stats, ...o });
    expect(linkOf("lost", null)).toBe("bad");
    expect(linkOf("poor", s({ upLossPct: 2 }))).toBe("fair");
    expect(linkOf("poor", s({ upLossPct: 12 }))).toBe("bad");
    expect(linkOf("poor", s({ rttMs: 900 }))).toBe("bad");
    expect(linkOf("good", s({ upLossPct: 50 }))).toBe("good");
    expect(linkOf("unknown", null)).toBe("fair");
  });
});

describe("audio first on a very weak link", () => {
  /** Runs one step per second from t=0 and returns the actions with their times. */
  function run(seq: { link: Link; cam: boolean | ((s: AudioFirstState) => boolean) }[], from: AudioFirstState = initialAudioFirst) {
    let s = from;
    const actions: [number, string][] = [];
    seq.forEach((x, i) => {
      const t = i * 1000;
      const out = step(s, x.link, typeof x.cam === "function" ? x.cam(s) : x.cam, t);
      s = out.state;
      if (out.action) actions.push([t, out.action]);
    });
    return { s, actions };
  }
  const secs = (n: number, link: Link, cam: boolean | ((s: AudioFirstState) => boolean)) => Array.from({ length: n }, () => ({ link, cam }));
  // The camera follows the logic: off while paused.
  const follows = (s: AudioFirstState) => !s.paused;

  it("pauses the camera after the link stays bad, and brings it back once it stays good", () => {
    const { actions } = run([...secs(PAUSE_AFTER_MS / 1000 + 1, "bad", follows), ...secs(RESUME_AFTER_MS / 1000 + 2, "good", follows)]);
    expect(actions).toEqual([
      [PAUSE_AFTER_MS, "pause"],
      [PAUSE_AFTER_MS + 1000 + RESUME_AFTER_MS, "resume"],
    ]);
  });

  it("ignores a short dip", () => {
    const { actions } = run([...secs(5, "bad", true), ...secs(2, "fair", true), ...secs(5, "bad", true)]);
    expect(actions).toEqual([]);
  });

  it("never touches a camera that was already off", () => {
    expect(run(secs(30, "bad", false)).actions).toEqual([]);
  });

  it("does not resume on a merely fair link", () => {
    const { actions } = run([...secs(9, "bad", follows), ...secs(60, "fair", follows)]);
    expect(actions).toEqual([[PAUSE_AFTER_MS, "pause"]]);
  });

  it("lets the person turn their camera back on, and leaves it alone for a while", () => {
    const paused = run(secs(9, "bad", follows)).s;
    expect(paused.paused).toBe(true);
    // They switch the camera on themselves while the link is still bad.
    const { s, actions } = run(secs(OVERRIDE_QUIET_MS / 1000 - 30, "bad", true), paused);
    expect(actions).toEqual([]);
    expect(s.paused).toBe(false);
  });
});
