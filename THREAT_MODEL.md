# Threat Model

Date: 2026-12-05. Phase 1. Scope: HowdyFace on the public internet (Vercel + LiveKit Cloud + Upstash Redis), anonymous link-based rooms, no accounts.
Labels: **[V]** verified (in code, or in provider docs, with the source in `DATA_RETENTION.md`), **[A]** assumption still to be verified, with the phase that verifies it.
Status per control: **Built** (in the code today), **Step 2** (built when going off the LAN), **Later** (a later phase, named).

---

## 1. What we protect

| Asset | Why it matters |
|---|---|
| Live audio and video | The whole point. Interception or a silent extra listener is the worst outcome. |
| Invite secret, host secret | Bearer credentials. Whoever holds them joins, or controls the room. |
| LiveKit API secret, Upstash token | Full control of every room / all app state. Server-only. |
| Display names, IP addresses | Personal data. Kept as little and as briefly as possible. |
| Service availability and free quota | 5,000 LiveKit participant-minutes and 500K Upstash commands a month on free tiers. Abuse can burn them and take the service down for everyone. |

## 2. Who might attack

| Attacker | Goal |
|---|---|
| Stranger on the internet | Find and join rooms they were not invited to. Guess links. |
| Former participant | Rejoin after being removed. Keep using an old link. |
| Invited participant | Act as the host. Remove others, end the room, publish in a broadcast. |
| Bot or script | Burn the free quota, overload the API, spam room creation. |
| Someone with a forwarded link | Join a call they should not be in. |
| Malicious page or script injected into ours (XSS) | Steal secrets from `sessionStorage` or the URL fragment. |
| Provider insider / provider compromise / legal request | Read media or metadata held by Vercel, LiveKit or Upstash. |

## 3. Trust boundaries

```text
 [Browser] ──(1) HTTPS──► [Vercel: Next.js route handlers] ──(2) HTTPS, API key──► [LiveKit Cloud API]
     │                              │  ▲
     │                              │  └──(3) signed webhooks── [LiveKit Cloud]
     │                              └──(5) HTTPS, bearer token──► [Upstash Redis, Mumbai]
     └──(4) WSS signaling + DTLS-SRTP media (TURN/TLS fallback)──► [LiveKit Cloud SFU]
```

1. **Browser → Vercel.** Nothing from the browser is trusted: role, room mode, names and identities are all checked or decided by the server.
2. **Vercel → LiveKit API.** Server SDK with the API secret. Only the server calls admin APIs.
3. **LiveKit → Vercel webhooks.** Untrusted until the signature is verified.
4. **Browser ↔ LiveKit SFU.** The browser holds a short-lived token scoped to one room and one identity. Since Phase 9, audio, video and in-call messages are **end-to-end encrypted** with a key LiveKit never receives (see I4). LiveKit still sees connection metadata: who connects (random identities), when, from which IP, how much data, and which tracks exist.
5. **Vercel → Upstash.** Only hashes, random IDs, counters and short-lived pending requests are stored.

## 4. Threats and controls (STRIDE)

### Spoofing

| # | Threat | Control | Status |
|---|---|---|---|
| S1 | Guessing a room link | Room ID 128-bit random, host secret 256-bit random, invite code 12 letters from 23 (~54 bits), all from `node:crypto` [V `secrets.ts`]. Room ID is not a credential. See D3 for why 54 bits is enough. | Built |
| S2 | Pretending to be the host | Role decided by which secret matches the stored hash, never by a client field [V `rooms.ts`, `livekit.ts`]. | Built |
| S3 | Claiming another participant's identity | Identities are server-generated random strings bound into the signed token [V]. | Built |
| S4 | Forged LiveKit webhook (e.g. fake `room_finished` to wipe state) | `WebhookReceiver` signature check with the API secret; unsigned, wrongly signed or altered bodies get 401 [V tests/security.test.ts]. | Built |
| S5 | Spoofed IP to dodge rate limits via `X-Forwarded-For` | On Vercel the header is overwritten by Vercel [V Vercel docs]. **The Cloudflare DNS record is DNS-only (grey cloud)** [V, set 2026-12-06]: if proxied, Vercel would see Cloudflare IPs and every visitor would share a bucket. | Built |

### Tampering

| # | Threat | Control | Status |
|---|---|---|---|
| T1 | Changing role or permissions in the token | JWT signed with the API secret; grants set server-side; `canUpdateOwnMetadata: false` [V]. | Built |
| T2 | Viewer publishing in a broadcast | Viewer grant has `canPublish: false`, `canPublishData: false` [V]. LiveKit enforces it. | Built |
| T3 | Injection via display names (XSS, bidi tricks) | zod schema, control and bidi characters stripped, 40-char cap [V `validation.ts`]; React escaping; no `dangerouslySetInnerHTML`. | Built |
| T4 | CSRF on state-changing routes | No cookies at all. `Origin` must equal `Host`, JSON content type required, 4 KB body cap [V `http.ts`]. | Built |

### Repudiation

| # | Threat | Control | Status |
|---|---|---|---|
| R1 | No record of who did what | **Accepted by design.** Rooms are anonymous and ephemeral, so there is no audit trail of participants. Operational logs record only error types, never names, secrets or IPs. | Accepted |

### Information disclosure

| # | Threat | Control | Status |
|---|---|---|---|
| I1 | Invite leaking through server logs, `Referer` or analytics | The host secret lives only in the URL **fragment** (never sent to servers) and in POST bodies [V]. **Accepted trade-off (user, 2026-12-06):** the short invite code is in the link's path, so it appears in Vercel's request logs for the logs' retention period. A plain link looked like spam to the people receiving it. The code dies with its room (4 h at most), so a code read from a log later opens nothing. `Referrer-Policy: no-referrer` [V]. The app never logs it. | Built |
| I2 | Room enumeration from error differences | Unknown room and wrong secret give the same `404 unavailable` and do the same hashing work [V]. Only a correct room ID of an *ended* room gets `410`. | Built |
| I3 | Secret theft by XSS | Per-request nonce CSP with `'strict-dynamic'`, no `'unsafe-inline'` scripts [V `src/proxy.ts`; browser test confirms an injected `onerror=` handler is blocked]. Styles keep `'unsafe-inline'` (style attributes cannot take nonces). Host secret lives in `sessionStorage` (cleared when the tab closes). | Built |
| I4 | LiveKit sees media | **End-to-end encryption (Phase 9).** The host's browser makes a random 128-bit call key; it travels only in the invite link's fragment (`#k=…`), never in a request, so neither Vercel nor LiveKit receives it [V: browser test records every request and WebSocket frame and finds neither key]. LiveKit's frame encryption (AES-GCM, key derived with PBKDF2) encrypts every audio/video frame and every in-call message (names, key changes) in the sender's browser. A browser test shows a person with the right code but a wrong key decodes no video and no names. Residual risks: (a) **the web app itself** comes from our server, so a compromised Vercel deployment could ship code that leaks the key; that is true of every browser-based E2EE app; (b) **whoever holds the link holds the key**: chat apps, browser history and synced tabs keep the fragment; (c) a person removed from a call keeps the key they had until the host resets the link, which sends everyone present a new key over the encrypted channel (key rotation, browser-tested); (d) frame headers, sizes and timing stay visible to LiveKit (needed for routing); (e) no safety-number check between participants, so the guarantee rests on the link reaching the right people. | Built |
| I5 | Display names visible to LiveKit Cloud | Since D10 names are not in tokens; they travel as in-call messages, which since Phase 9 are end-to-end encrypted, so LiveKit relays them without being able to read them [V: unit test for tokens, browser test for a wrong-key reader]. | Built |
| I6 | Server secrets reaching the browser | `server-only` import on every server module [V]; no `NEXT_PUBLIC_` secrets; `.env*` git-ignored [V]; CI secret scan. Repo is public, so any leaked secret must be rotated at once. | Built / CI in Step 2 |
| I7 | Raw IPs kept in Redis | Rate-limit keys use an HMAC of the IP, not the IP, and expire with their window [V `rate-limit.ts`]. | Built |

### Denial of service and quota abuse

| # | Threat | Control | Status |
|---|---|---|---|
| D1 | Script creates thousands of rooms | Per-IP limit **and** a global hourly cap, both in Redis so they hold across all Vercel instances, plus at most 50 live rooms (counted on LiveKit) [V]. | Built |
| D2 | Bots join rooms to burn LiveKit minutes | Per-IP join limit, per-room participant caps (12 / 100), 4-hour hard lifetime, room closes 2 min after the last person leaves, 50 live rooms at most [V]. | Built |
| D3 | Brute-forcing invite codes | 10 failed joins per IP per 10 min, then 429 [V]. An unknown code and a wrong one give the same answer. The short-link page never looks the code up; only the rate-limited join request does. With at most 50 live rooms, ~54 bits leaves ~4×10¹⁴ guesses per hit: even 100,000 IPs at the limit would need hundreds of thousands of years, and each room lives 4 h at most. A per-room failure counter was **rejected**: an attacker could use it to lock real guests out of a room. | Built |
| D4 | Burning Upstash's 500K commands/month | Each request uses a fixed, small number of commands (counted in SECURITY.md §4). Waiting-room polling is bounded. Upstash's console offers no usage alert on the free tier [V, checked 2026-12-06], so usage is checked by hand for now; an in-app check is a Phase 8 item. | Partly built |
| D5 | Distributed bots (many IPs) | Per-IP limits do not stop them. Global caps keep the damage bounded. A bot challenge (e.g. Cloudflare Turnstile, free) is the next step if abuse is seen. | Decision D11 |

### Elevation of privilege

| # | Threat | Control | Status |
|---|---|---|---|
| E1 | Removed participant rejoins with the same link | **Gap today**: the invite is reusable. Fix: host can rotate the invite (old link dies) and turn on host approval. | Phase 5 |
| E2 | Removed participant rejoins with their still-valid token | LiveKit cannot revoke a token, and a token is used directly against LiveKit, so a server-side "removed" list would not help. Join tokens now last **2 minutes** [V test]; connected clients keep working because LiveKit refreshes their token [A: to be observed in a call longer than 2 min, Step 3]. Residual: a removed person may reconnect with a refreshed token for a short time [A, measured in Phase 5]. | Built (residual open) |
| E3 | Client calling LiveKit admin APIs directly | No client gets `roomAdmin` [V]. Host actions go through our routes, which check the host secret. | Built |
| E4 | Old link working after the room ended | Room record deleted, tombstone kept 24 h, LiveKit room deleted [V]. LiveKit **does** recreate a deleted room for a token that hasn't expired [V, seen 2026-12-13], so the webhook deletes an ended room that starts again, and apps check after every reconnect. | Built |

## 5. Abuse of the service itself (not a technical attack)

A free, anonymous video service can be used to share illegal content live. Because nothing is recorded, there is nothing to moderate afterwards. HowdyFace is an online intermediary in India, so it needs at minimum: Terms of Use and a Privacy Policy, a published grievance contact, and a way to report a room's link [A: exact obligations under the IT Rules 2021, to be confirmed against Howdy's own legal pages (Howdy ADR-019)]. Tracked as decision D12; built 2026-12-08 (`/terms`, `/privacy`, `/contact` with a Grievance Officer and a "report a call" route by email). The only in-call remedy is ending a live call, because calls are encrypted and unrecorded.

## 6. Accepted risks (you decide; listed so nothing is hidden)

1. **End-to-end encryption trusts the web app** we serve, and the link: whoever has the link has the key (I4 a–e).
2. **Forwarded links work**: anyone holding the invite can join until it is rotated or the room ends. Host approval (Phase 5) is the mitigation.
3. **No audit trail** of participants (R1). That is the privacy promise.
4. **Provider metadata is outside our control** (see `DATA_RETENTION.md`).
5. **Free tiers are a single point of failure**: if quota runs out, calls stop until the month resets.
