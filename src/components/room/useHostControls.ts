"use client";

import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, type RemoteParticipant } from "livekit-client";
import { useCallback, useEffect, useState } from "react";
import { DATA_TOPIC } from "@/lib/room-data";

export interface WaitingGuest {
  requestId: string;
  name: string;
}

/**
 * The host's room controls: the waiting room, join requests, and resetting the invite.
 * The server nudges the host's app when someone asks to join; the list itself comes from
 * our API (with the host secret), so guests' names never pass through LiveKit.
 * Toggles and answers are optimistic: they change on press and roll back on failure.
 */
export function useHostControls(roomId: string, hostSecret: string | undefined, onNotice: (msg: string) => void) {
  const room = useRoomContext();
  const [askToJoin, setAsk] = useState(false);
  const [requests, setRequests] = useState<WaitingGuest[]>([]);

  const call = useCallback(
    (path: string, method: string, extra: object = {}) =>
      fetch(`/api/rooms/${roomId}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostSecret, ...extra }),
      }).catch(() => null),
    [roomId, hostSecret],
  );

  const refresh = useCallback(async () => {
    if (!hostSecret) return;
    const res = await call("/requests", "POST");
    if (!res?.ok) return;
    const data = (await res.json()) as { askToJoin: boolean; requests: WaitingGuest[] };
    setAsk(data.askToJoin);
    setRequests(data.requests);
  }, [call, hostSecret]);

  useEffect(() => {
    if (!hostSecret) return;
    const dec = new TextDecoder();
    // From the server only (no sender): "someone is waiting, fetch the list".
    const onData = (payload: Uint8Array, from?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (topic !== DATA_TOPIC || from) return;
      try {
        if ((JSON.parse(dec.decode(payload)) as { t?: string }).t === "requests") void refresh();
      } catch {
        /* not ours */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first fetch of the waiting list; state is set after the response
    void refresh();
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, hostSecret, refresh]);

  // Backup in case a nudge is lost: while the waiting room is on, look again every 10 s.
  useEffect(() => {
    if (!askToJoin) return;
    const t = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(t);
  }, [askToJoin, refresh]);

  async function toggleAskToJoin() {
    const next = !askToJoin;
    setAsk(next);
    const res = await call("", "PATCH", { askToJoin: next });
    if (!res?.ok) {
      setAsk(!next);
      onNotice("Couldn't change that. Try again");
    } else onNotice(next ? "New people will wait for you to let them in" : "People with the link join straight away");
  }

  async function decide(requestId: string, admit: boolean) {
    const before = requests;
    setRequests((r) => r.filter((x) => x.requestId !== requestId));
    const res = await call(`/requests/${requestId}`, "PATCH", { admit });
    if (res?.status === 410) onNotice("They stopped waiting");
    else if (!res?.ok) {
      setRequests(before);
      onNotice("Couldn't answer. Try again");
    }
  }

  /** Returns the new invite code, or null. */
  async function resetInvite(): Promise<string | null> {
    const res = await call("/invite", "POST");
    if (!res?.ok) {
      onNotice("Couldn't reset the link. Try again");
      return null;
    }
    return ((await res.json()) as { inviteSecret: string }).inviteSecret;
  }

  return { askToJoin, toggleAskToJoin, requests, decide, resetInvite };
}
