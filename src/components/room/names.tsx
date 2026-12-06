"use client";

import { useRoomContext } from "@livekit/components-react";
import { ConnectionState, RoomEvent, type Participant, type RemoteParticipant } from "livekit-client";
import { createContext, useContext, useEffect, useState } from "react";
import { DATA_TOPIC } from "@/lib/room-data";
import { sanitizeDisplayName } from "@/lib/validation";

/**
 * Names travel between people's apps inside the call, never through our server or into
 * LiveKit's records (D10). LiveKit only relays the message, like any other in-call data.
 *
 * Each app announces its name when it connects and to each newcomer, and answers anyone it
 * hears from for the first time. A name is tied to the sender LiveKit reports, so nobody
 * can rename someone else. Broadcast viewers are not allowed to send data, which is fine:
 * they are counted, not shown.
 */

const Names = createContext<{ names: Record<string, string>; myName: string }>({ names: {}, myName: "" });

export function NamesProvider({ myName, canSend, children }: { myName: string; canSend: boolean; children: React.ReactNode }) {
  const room = useRoomContext();
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const answered = new Set<string>();
    const send = (to?: string[]) => {
      if (!canSend || room.state !== ConnectionState.Connected) return;
      void room.localParticipant
        .publishData(enc.encode(JSON.stringify({ t: "name", n: myName })), { reliable: true, topic: DATA_TOPIC, destinationIdentities: to })
        .catch(() => {});
    };
    const onData = (payload: Uint8Array, from?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (topic !== DATA_TOPIC || !from) return;
      let msg: unknown;
      try {
        msg = JSON.parse(dec.decode(payload));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object" || (msg as { t?: unknown }).t !== "name") return;
      const raw = (msg as { n?: unknown }).n;
      const name = typeof raw === "string" ? sanitizeDisplayName(raw).slice(0, 40) : "";
      if (!name) return;
      setNames((prev) => (prev[from.identity] === name ? prev : { ...prev, [from.identity]: name }));
      if (!answered.has(from.identity)) {
        answered.add(from.identity);
        send([from.identity]);
      }
    };
    const onJoin = (p: RemoteParticipant) => send([p.identity]);
    const onConnected = () => send();
    room.on(RoomEvent.DataReceived, onData).on(RoomEvent.ParticipantConnected, onJoin).on(RoomEvent.Connected, onConnected);
    send();
    return () => {
      room.off(RoomEvent.DataReceived, onData).off(RoomEvent.ParticipantConnected, onJoin).off(RoomEvent.Connected, onConnected);
    };
  }, [room, myName, canSend]);

  return <Names.Provider value={{ names, myName }}>{children}</Names.Provider>;
}

/** The name to show for someone; "Guest" until their app has said who they are. */
export function useDisplayName(p: Participant): string {
  const { names, myName } = useContext(Names);
  return (p.isLocal ? myName : names[p.identity]) || "Guest";
}
