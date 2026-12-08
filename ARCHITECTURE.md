# Architecture

Date: 2026-12-05. Status: **proposed (Phase 0), not implemented.**
Label key ([V] verified, [A] assumption) is defined in `PROJECT_AUDIT.md`.

---

## 1. System overview

```text
                         HTTPS (TLS)                             WSS signaling + DTLS-SRTP media
  ┌──────────────┐  ───────────────────►  ┌─────────────────────┐        ┌──────────────────────┐
  │   Browser    │   pages, /api/* JSON   │  Vercel (Next.js)    │        │  LiveKit SFU          │
  │  (Next.js    │  ◄───────────────────  │  - App Router pages  │        │  (LiveKit Cloud or    │
  │   client)    │                        │  - Route handlers    │ server │   self-hosted VPS)    │
  │              │                        │    (Node runtime)    │  SDK   │  - rooms, tracks      │
  │  livekit-    │ ════════════════════════════════════════════════════► │  - simulcast, dynacast│
  │  client SDK  │   join with short-lived JWT issued by Vercel  │ ─────► │  - embedded TURN      │
  └──────────────┘                        │  - webhook receiver  │ ◄───── │  - webhooks           │
                                          └─────────┬───────────┘ signed  └──────────────────────┘
                                                    │ TLS (REST)          webhooks
                                          ┌─────────▼───────────┐
                                          │ Ephemeral store      │
                                          │ (Upstash Redis, TTL) │
                                          │ room state, invite   │
                                          │ hashes, admission    │
                                          │ queue, rate limits   │
                                          └─────────────────────┘
```

| Component | Responsibility | Holds secrets? |
|---|---|---|
| Browser app | UI, device handling, media capture, rendering, diagnostics | No. Only its own short-lived tokens and bearer secrets. |
| Next.js route handlers (Vercel, Node runtime) | Create rooms, validate invites, run admission, **mint LiveKit tokens**, host actions, receive webhooks, rate limiting | Yes: `LIVEKIT_API_SECRET`, Redis token |
| LiveKit SFU | Signaling, media routing, simulcast layer selection, TURN, room timeouts | Its own API key and secret |
| Ephemeral store | Short-lived application state with TTL on every key | No (receives only hashes of secrets) |

Media **never** passes through Vercel. Vercel functions are short request/response handlers only. **[V]** The brief requires this, and the SFU's UDP needs require it.

---

## 2. Why each external piece exists

- **SFU (LiveKit).** Mesh P2P does not scale past about 3–4 participants (each sender uploads N−1 streams) and cannot serve broadcast to many viewers. An SFU forwards one upload to many subscribers and picks simulcast layers per subscriber.
- **Ephemeral store (Redis).** Vercel functions are stateless and run as many instances. These features need state shared across instances: **revocation**, **admission queues**, and **distributed rate limits**. The brief forbids relying on process-local counters. LiveKit room metadata could hold some of this state, but it cannot do rate limiting or keep state for rooms that have not been created on the SFU yet, so one small store is the simplest correct choice. Every key has a TTL; nothing is permanent.
- **No database, no accounts, no analytics.**

---

## 3. Room model

```text
Room {
  roomId        128-bit random, base64url        // public identifier, NOT a credential
  mode          "meeting" | "broadcast"
  admission     "open" | "host_approval"
  status        "active" | "ended"
  createdAt, expiresAt                            // hard cap, e.g. 4h (configurable)
  hostKeyHash   SHA-256(hostSecret)
  inviteHash    SHA-256(inviteSecret)             // rotating it = revocation
  inviteVersion integer
}
```

Proposed Redis keys (all with TTL ≤ room `expiresAt`):

| Key | Value | TTL |
|---|---|---|
| `room:{roomId}` | room hash (above) | until `expiresAt` |
| `room:{roomId}:pending:{reqId}` | `{displayName, reqSecretHash, state}` | ~2 min |
| `room:{roomId}:ended` | tombstone, so ended links show "ended" instead of "not found" | e.g. 24 h, holds no personal data |
| `rl:{bucket}:{clientHash}` | rate-limit counters | window length |

Display names live only in the LiveKit participant `name` and, briefly, in pending admission requests. They are never logged.

---

## 4. Roles and permissions (all enforced server-side)

The server derives the role from **which secret was presented**, never from a client-supplied field.

| Role | How obtained | LiveKit grant (`VideoGrant`) | App actions via our API |
|---|---|---|---|
| Host | holds `hostSecret` (issued once at creation) | `roomJoin`, `canPublish`, `canSubscribe`, `canPublishData` | admit/reject, remove participant, mute participant, rotate invite, end room |
| Participant (meeting) | valid `inviteSecret` (+ admission if enabled) | `roomJoin`, `canPublish` (camera, mic, screen share), `canSubscribe`, `canPublishData` | leave |
| Viewer (broadcast) | valid `inviteSecret` (+ admission) | `roomJoin`, `canPublish: false`, `canSubscribe`, `canPublishData: false` | leave |

- The host does **not** get `roomAdmin` in its LiveKit token. That grant would let the browser call LiveKit's admin API directly. Host actions go through our route handlers, which check `hostSecret` and then call LiveKit's server API (`RoomServiceClient`). **[A]** Exact grant fields and `canPublishSources` are to be confirmed against `livekit-server-sdk` 2.20 in Phase 4.
- Participant identity is a server-generated random ID, so a client cannot claim another participant's identity.
- LiveKit tokens are short-lived (proposed 10 min to *join*). **[A]** LiveKit refreshes the token of a connected client over the signaling channel. Confirm in Phase 4, and confirm that removal and room deletion take effect immediately regardless of token lifetime.

---

## 5. Invitation design

```text
https://<app>/{code}            e.g. /kmtp-wqrs-bhdz   (guests, since 2026-12-06)
https://<app>/r/{roomId}#i={inviteSecret}              (host's own tab; older invites)
```

- **Short invite code (2026-12-06):** the shared link is `/{code}`, 12 letters from a 23-letter alphabet without i/l/o (~54 bits), shown as `xxxx-xxxx-xxxx`. The code *is* the invite secret. The server keeps `hf:code:{SHA-256(code)} → roomId` until the room expires, and `POST /api/join {code, displayName}` joins with it under the same rate limits as the room route. The code's first letter also carries the mode, so the join page knows whether to ask for the camera before anyone joins. That is only a hint, and the server decides the role. Trade-off: the code is in the path, so it reaches Vercel's request logs (see THREAT_MODEL I1). A chat preview card (`/og/howdyface-invite.png`, the same for every link) makes the link look trustworthy.
- Before short codes, `inviteSecret` was 256 bits, base64url, in the fragment. Those links keep working until their rooms end.
- It sits in the **fragment**, which browsers never send in HTTP requests. It therefore stays out of Vercel's request logs (they record search params [V]), `Referer` headers, and proxy logs. The page reads it client-side and sends it in a `POST` body to `/api/rooms/{roomId}/join`.
- The server stores only `SHA-256(inviteSecret)` and compares in constant time. A high-entropy random secret does not need a slow KDF.
- **Revocation:** the host rotates the invite. A new secret replaces the hash and the old link stops working. Already-admitted participants are not affected unless removed.
- **Expiry:** the invite dies with the room TTL.
- **Anti-enumeration:** an unknown room, a wrong secret and an expired invite all return the same generic error and status. Rate limits are applied per client and per room.
- **Replay resistance:** the invite is a reusable bearer link by design, since many people need it. Replay is bounded by expiry, rotation, optional host approval, and a per-room participant cap. A one-time-use invite per person would need the host to share a separate link with each person. That can be offered as an option later. **[Trade-off, flagged.]**
- `hostSecret` is returned once in the creation response and kept in the creator's `sessionStorage`. A separate private "host link" (`#h=…`, also fragment-only) lets the host rejoin from another tab. It is never part of the shareable invite.

---

## 6. API surface (proposed)

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /api/rooms` | rate limit | Create room (mode, admission). Returns `roomId`, `inviteSecret`, `hostSecret`. |
| `POST /api/rooms/{id}/join` | invite or host secret | Validate. Returns either a LiveKit token or `{pending, reqId, reqSecret}`. |
| `POST /api/rooms/{id}/admission/{reqId}` | `reqSecret` (guest polling) | Poll status. Returns a token once admitted. Short TTL, bounded polling. |
| `DELETE /api/rooms/{id}/admission/{reqId}` | `reqSecret` | Guest cancels. |
| `POST /api/rooms/{id}/admission/{reqId}/decision` | host secret | Approve or reject. |
| `POST /api/rooms/{id}/participants/{pid}/remove` | host secret | Remove participant (LiveKit `removeParticipant`). |
| `POST /api/rooms/{id}/invite/rotate` | host secret | Revoke and reissue the invite. |
| `DELETE /api/rooms/{id}` | host secret | End room: LiveKit `deleteRoom`, delete keys, write tombstone. |
| `POST /api/livekit/webhook` | LiveKit webhook signature | `room_finished` / `participant_left` trigger cleanup. |

All request bodies are validated with a schema (zod). JSON only. Same-origin only, with no CORS headers emitted. State-changing routes also check `Origin` (CSRF defence; no cookies are used for auth, which removes most CSRF exposure).

Host notification of join requests: the server pushes a LiveKit data message to the host's identity (server SDK `sendData`). The host UI fetches nothing it isn't entitled to. **[A]** Verify the server-to-participant data API in Phase 5. Fallback: the host polls.

---

## 7. Room lifecycle and cleanup

```text
create ─► invite ─► (admission) ─► active ─► participants leave ─► host ends / timeout ─► destroyed
```

Cleanup is **backend-controlled**, with three independent layers, so a crashed browser can never leave a room alive:

1. **Explicit:** host "End room" leads to `deleteRoom` on LiveKit, Redis keys deleted, and a tombstone written.
2. **SFU timeouts:** the room is created server-side with `emptyTimeout` and `departureTimeout` (closed when nobody is left), and `maxParticipants`. LiveKit then fires the `room_finished` webhook, and our handler deletes the Redis state. **[A]** Field names to be confirmed in Phase 4/5.
3. **TTL backstop:** every Redis key expires at or before the room's hard cap even if webhooks are lost. Token expiry means no *new* joins after expiry.

Host disconnects. Default proposal: the room stays up for a grace period (e.g. 2 min). After that, a meeting room continues without host controls until it empties. A broadcast room ends, since nothing is left to broadcast. **[Product decision, flagged in roadmap.]**

---

## 8. Client architecture

```text
src/
├── app/                      # routes: /, /r/[roomId] (pre-join → waiting → call → ended), /api/*
├── components/ui/            # Button (3D yellow primary, secondary, destructive), etc.
├── components/video/         # VideoTile, Grid, ScreenShareStage
├── components/controls/      # ControlBar, DeviceMenu, HostMenu
├── features/
│   ├── room-session/         # connect/reconnect state machine around livekit-client Room
│   ├── media-devices/        # getUserMedia, permissions, device switching, errors
│   ├── admission/            # waiting room client + host panel
│   └── network-monitoring/   # getStats/LiveKit quality → diagnostics model
├── lib/                      # validation schemas, crypto helpers, env parsing
└── server/                   # server-only: room service, tokens, store, rate limit, webhook
```

Folders are created only when they get code. `server/` modules import `server-only` so they cannot be bundled into client code.

- **Media & quality:** `livekit-client` with `adaptiveStream: true` (subscribe only to visible tiles at the rendered size), `dynacast: true` (stop encoding unused layers), and simulcast on camera tracks with 720p/360p/180p layers. Audio gets priority. Audio-only fallback: when connection quality is poor, the client stops subscribing to video and shows a banner. **[A]** Exact option names to be checked in Phase 4/8.
- **Reconnection:** LiveKit's built-in ICE restart and resume, plus our bounded state machine (`connecting → connected → reconnecting → disconnected/failed`), a single active `Room` instance (no duplicate connections), and a user-visible state.
- **Diagnostics:** a panel hidden by default that reads `RTCPeerConnection.getStats()`/LiveKit stats. It shows aggregates only and is never sent anywhere.
- **Mobile:** `100dvh`, `env(safe-area-inset-*)`, `playsinline` + `muted` local preview, Fullscreen API where available (not iOS Safari for arbitrary elements **[A]**), Screen Wake Lock API where supported, `visibilitychange` handling.

---

## 9. Security architecture overview

Full threat model in Phase 1 (`THREAT_MODEL.md`). Initial view:

**Trust boundaries:** (1) browser ↔ Vercel, (2) Vercel ↔ LiveKit API, (3) LiveKit → Vercel webhooks, (4) browser ↔ LiveKit media, (5) Vercel ↔ Redis.

| Threat | Control |
|---|---|
| Room guessing / enumeration | 128-bit room IDs are not credentials. 256-bit invite secrets. Uniform errors. Rate limits. |
| Invite leakage via logs/Referer | Fragment-only secrets, `Referrer-Policy: no-referrer` |
| Privilege escalation (fake host) | Role derived server-side from the secret presented. Host actions are server-mediated. No `roomAdmin` grant to clients. |
| Token theft / reuse | Short TTL. Identity bound in the token. Room-scoped grant. |
| Server secret exposure | Server-only env vars, `server-only` imports, no `NEXT_PUBLIC_` secrets, CI secret scan |
| XSS (display names are user input) | React escaping, no `dangerouslySetInnerHTML`, length and charset validation, strict CSP with nonces |
| CSRF | No cookie auth. `Origin` check. JSON content-type required. |
| Resource abuse | Distributed rate limits (create, join, poll, host actions), room hard TTL, `maxParticipants` |
| Forged webhooks | LiveKit `WebhookReceiver` signature verification |
| Media interception | DTLS-SRTP (mandatory in WebRTC) between client and SFU. **The SFU can see media unless E2EE is enabled.** |
| SSRF | No server-side fetches of user-supplied URLs |

**Headers:** CSP (`default-src 'self'`; `connect-src` self + LiveKit `wss://`/`https://` URL; `worker-src 'self' blob:` if E2EE is used), `Permissions-Policy: camera=(self), microphone=(self), display-capture=(self)`, HSTS, `X-Content-Type-Options`, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`.

**E2EE (built in Phase 9):** the host's browser makes a 128-bit call key, carried only in the invite fragment (`#k=<key>` or `#k=<key>.<slot>`), so neither Vercel nor LiveKit sees it. LiveKit's frame encryption runs in a Web Worker (`worker-src 'self' blob:`) with a shared-key provider that holds a 16-slot key ring (`src/components/room/e2ee.ts`). Resetting the invite link also rotates the key: the host's app sends the next key to everyone present as an in-call message (encrypted under the current key) and switches. The server stores only `e2ee: true` on the room, so a guest who arrives with a typed code (no key) is told to open the full link instead of joining to black tiles. Cost: LiveKit turns off Opus RED (redundant audio) under E2EE; Opus in-band FEC and DTX remain.
