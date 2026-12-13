"use client";

import { useRoomContext } from "@livekit/components-react";
import {
  BaseKeyProvider,
  createKeyMaterialFromString,
  getBrowser,
  ParticipantEvent,
  RoomEvent,
  type RemoteParticipant,
  type Room,
} from "livekit-client";
import { useCallback, useEffect, useRef } from "react";
import { canEncryptFrames, nextCallKey, parseKeyParam, formatKeyParam, type CallKey } from "@/lib/e2ee-key";

/**
 * One shared key for the whole call, held in a ring of 16 slots so the host can switch to a new
 * key (after resetting the invite link) while frames under the old one are still arriving.
 * A wrong key never makes LiveKit give up on a person: it keeps trying the keys it has.
 */
export class CallKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ sharedKey: true, ratchetWindowSize: 0, failureTolerance: -1 });
  }

  /** Puts `k` in its slot and makes it the key this app encrypts with. */
  async use(k: CallKey) {
    this.onSetEncryptionKey(await createKeyMaterialFromString(k.key), undefined, k.index);
  }
}

export interface CallCrypto {
  keyProvider: CallKeyProvider;
  worker: Worker;
}

/** Whether the way LiveKit will encrypt in this browser really exists here. */
function browserCanEncrypt(): boolean {
  const b = getBrowser();
  return canEncryptFrames({
    claimsChromium: b?.name === "Chrome" && b.os !== "iOS",
    encodedStreams: typeof RTCRtpSender !== "undefined" && "createEncodedStreams" in RTCRtpSender.prototype,
    scriptTransform: typeof RTCRtpScriptTransform !== "undefined",
  });
}

/** LiveKit puts this mark on a sender once its encryption is attached (E2EE_FLAG in livekit-client). */
const ENCRYPTED_MARK = "lk_e2ee";

/**
 * Fail closed: LiveKit carries on, unencrypted and still reporting "encrypted", when it cannot
 * attach encryption to a track. This checks every outgoing track the moment its sender exists,
 * before anything is negotiated, so no unencrypted frame leaves the device. LiveKit attaches its
 * encryption in the same event, from a listener added when the Room was made, so it runs first.
 */
export function guardEncryption(room: Room, onUnsafe: () => void): () => void {
  const check = (sender: RTCRtpSender) => {
    if (!room.isE2EEEnabled || ENCRYPTED_MARK in sender) return;
    void sender.replaceTrack(null).catch(() => {});
    onUnsafe();
    void room.disconnect();
  };
  room.localParticipant.on(ParticipantEvent.LocalSenderCreated, check);
  return () => {
    room.localParticipant.off(ParticipantEvent.LocalSenderCreated, check);
  };
}

/**
 * The encryption setup, made with the Room (LiveKit needs it from the start); null where the
 * browser can't encrypt frames. Nothing is encrypted until `setE2EEEnabled(true)` at join,
 * which happens when the link has a key.
 */
export function createCallCrypto(): CallCrypto | null {
  if (typeof window === "undefined" || !browserCanEncrypt()) return null;
  return {
    keyProvider: new CallKeyProvider(),
    worker: new Worker(new URL("livekit-client/e2ee-worker", import.meta.url)),
  };
}

/** In-call message topic for a new key. LiveKit encrypts in-call messages with the current key. */
const KEY_TOPIC = "hf-key";

/**
 * Key changes inside the call. The host's app sends the next key to everyone present, as an
 * in-call message (itself encrypted with the current key, so a person already removed from the
 * call, or the media server, cannot read it), then switches. Everyone else switches when it
 * arrives, and only from the host.
 */
export function useCallKey(
  crypto: CallCrypto | null,
  current: CallKey | undefined,
  isHostIdentity: (p: RemoteParticipant) => boolean,
  onKeyChange: (k: CallKey) => void,
) {
  const room = useRoomContext();
  const latest = useRef(current);
  const hostCheck = useRef(isHostIdentity);
  const changed = useRef(onKeyChange);
  useEffect(() => {
    latest.current = current;
    hostCheck.current = isHostIdentity;
    changed.current = onKeyChange;
  }, [current, isHostIdentity, onKeyChange]);

  useEffect(() => {
    if (!crypto) return;
    const dec = new TextDecoder();
    const onData = (payload: Uint8Array, from?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (topic !== KEY_TOPIC || !from || !hostCheck.current(from)) return;
      let k: CallKey | null = null;
      try {
        k = parseKeyParam((JSON.parse(dec.decode(payload)) as { k?: string }).k);
      } catch {
        return;
      }
      if (!k) return;
      void crypto.keyProvider.use(k).then(() => changed.current(k));
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [crypto, room]);

  /** Host: make the next key, give it to everyone here, and switch. Returns it for the new link. */
  const rotate = useCallback(async (): Promise<CallKey | undefined> => {
    const now = latest.current;
    if (!crypto || !now) return undefined;
    const next = nextCallKey(now);
    // Everyone holds the new key before anyone encrypts with it: send first, then switch.
    await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ k: formatKeyParam(next) })), {
      reliable: true,
      topic: KEY_TOPIC,
    });
    await crypto.keyProvider.use(next);
    changed.current(next);
    return next;
  }, [crypto, room]);

  return rotate;
}
