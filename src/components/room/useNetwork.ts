"use client";

import { useConnectionQualityIndicator, useRoomContext } from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track, type LocalTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { initialAudioFirst, step } from "@/features/network/audioFirst";
import { linkOf, mergeReports, summarize, type CallStats, type Loss, type StatsEntry, type Totals } from "@/features/network/stats";

const EVERY_MS = 2000;

/**
 * Watches the call's connection: samples WebRTC statistics every 2 seconds for the connection
 * panel, counts reconnects, and runs the audio-first fallback (pauses your camera on a very weak
 * link, brings it back when the link recovers). Nothing leaves the device.
 */
export function useNetwork(connected: boolean, publishes: boolean, onNotice: (m: string) => void) {
  const room = useRoomContext();
  const { quality } = useConnectionQualityIndicator({ participant: room.localParticipant });
  const [stats, setStats] = useState<CallStats | null>(null);
  const [reconnects, setReconnects] = useState(0);
  const latest = useRef<CallStats | null>(null);
  const qualityRef = useRef(quality);
  const notice = useRef(onNotice);
  useEffect(() => {
    qualityRef.current = quality;
    notice.current = onNotice;
  }, [quality, onNotice]);

  // Every reconnect attempt counts once, whether only signalling or media too dropped.
  useEffect(() => {
    let inReconnect = false;
    const onState = (s: ConnectionState) => {
      const reconnecting = s === ConnectionState.Reconnecting || s === ConnectionState.SignalReconnecting;
      if (reconnecting && !inReconnect) setReconnects((n) => n + 1);
      inReconnect = reconnecting;
    };
    room.on(RoomEvent.ConnectionStateChanged, onState);
    return () => {
      room.off(RoomEvent.ConnectionStateChanged, onState);
    };
  }, [room]);

  // Statistics.
  useEffect(() => {
    if (!connected) return;
    let totals: Totals | null = null;
    let loss: Loss | null = null;
    let stopped = false;
    const sample = async () => {
      const tracks = [
        ...room.localParticipant.trackPublications.values(),
        ...[...room.remoteParticipants.values()].flatMap((p) => [...p.trackPublications.values()]),
      ]
        .map((pub) => pub.track)
        .filter((t): t is NonNullable<typeof t> => !!t);
      const reports = await Promise.all(tracks.map((t) => t.getRTCStatsReport().catch(() => undefined)));
      if (stopped) return;
      const all = mergeReports(reports.filter((r): r is RTCStatsReport => !!r).map((r) => r.values() as Iterable<StatsEntry>));
      const out = summarize(all, totals, loss, performance.now());
      totals = out.totals;
      loss = out.loss;
      latest.current = out.stats;
      setStats(out.stats);
    };
    void sample();
    const t = setInterval(() => void sample(), EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [connected, room]);

  // Audio first.
  useEffect(() => {
    if (!connected || !publishes) return;
    let state = initialAudioFirst;
    const t = setInterval(() => {
      const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const track = pub?.track as LocalTrack | undefined;
      const camOn = !!track && !pub!.isMuted;
      const out = step(state, linkOf(qualityRef.current, latest.current), camOn, Date.now());
      state = out.state;
      if (out.action === "pause" && track) {
        void track.mute().then(() => notice.current("Weak connection. Your video is paused so your voice stays clear"));
      } else if (out.action === "resume" && track) {
        void track
          .unmute()
          .then(() => notice.current("Connection is better. Your video is back"))
          .catch(() => {});
      }
    }, 1000);
    return () => clearInterval(t);
  }, [connected, publishes, room]);

  return { stats, reconnects, quality };
}
