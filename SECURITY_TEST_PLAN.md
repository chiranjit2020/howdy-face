# Security test plan and results (Phase 9)

Run on 2026-12-08 against a local production build connected to LiveKit Cloud (in-memory rate
limits, so tests don't use up the live site's limits). "Unit" = `npm test` (Vitest), "Browser" =
Playwright (`tests/e2e/`), "Manual" = done by hand.

| # | Phase 9 task | What is checked | How | Result |
|---|---|---|---|---|
| 1 | Review the threat model | Every trust boundary re-read for E2EE; I4 and I5 rewritten with residual risks; accepted risks updated | `THREAT_MODEL.md` | Done |
| 2 | Authorisation boundaries | Every host route (end, settings, reset invite, list requests, decide request, remove person) refuses another room's host secret, a made-up secret (same answer, no enumeration) and a guest code; the host can't be removed; unknown fields are refused; a foreign `Origin` is refused even with the right secret (CSRF) | Browser `security.spec.ts` "host actions accept only that room's host secret"; Unit `rooms.test.ts`, `room-controls.test.ts` | Pass |
| 3 | Room isolation | Room B's secret does nothing to room A, and room B stays controllable by its own host; tokens name one room and never grant `roomAdmin`; waiting-room requests of different rooms stay apart | Browser `security.spec.ts`; Unit "never grants roomAdmin and scopes the token to one room", "keeps requests of different rooms apart" | Pass |
| 4 | Token expiration | Join tokens expire within 2 minutes; LiveKit refreshes them only while connected | Unit "issues join tokens that expire within 2 minutes" | Pass |
| 5 | Invitation revocation | Reset link: old code stops at once, new one works; the call key rotates with it (new link carries slot `.1`); people present keep seeing each other after the rotation | Browser "the host lets a waiting guest in, and resetting the link locks out the old one", "calls are end-to-end encrypted…"; Unit "reset invite link" | Pass |
| 6 | Dependency audit | `npm audit` (all and production only); CI fails on high/critical | `npm audit` → **0 vulnerabilities**; `.github/workflows/ci.yml` | Pass |
| 7 | Secret handling | No server secret (`LIVEKIT_API_SECRET`, `UPSTASH_REDIS_REST_TOKEN`, `RATE_LIMIT_HMAC_KEY`) in any page or script the browser downloads; no secret value in any of the 40 commits on any branch; `.env.cloud.local` and `.env.local` git-ignored; `.env.example` holds placeholders only | Browser "no server secret ever reaches the browser"; Manual history scan comparing every secret value from the local env file against `git log --all -p` (values never printed) | Pass |
| 8 | Data cleanup | Ending a call: the code answers "ended", the host secret no longer joins, and **LiveKit's room is deleted** (checked with LiveKit's API); Redis keys all carry expiries; rooms disappear after 4 h even if nobody ends them | Browser `security.spec.ts`; Unit `redis.test.ts` "every key expiring on its own", "forgets a room when its lifetime runs out" | Pass |
| 9 | E2EE evaluation and implementation | Built (see below). The key never appears in any request or WebSocket frame either browser sends; a wrong key decodes no video and no names; a keyless typed code is stopped with "Open the whole invite link"; the connection panel says "End-to-end" | Browser "calls are end-to-end encrypted: the key never reaches a server, and without it there is nothing to see"; Unit `e2ee.test.ts` | Pass |
| 10 | Security documentation | `THREAT_MODEL.md`, `SECURITY.md` (guarantees table), `DATA_RETENTION.md`, `ARCHITECTURE.md`, this file | — | Done |

Also run with the suite: security headers, per-request nonce CSP blocking an injected script,
API responses that may not load anything, webhook signature checks, tampered invites rejected
without revealing whether the room exists.

## End-to-end encryption: design in one paragraph

The host's browser draws 128 random bits when it creates the call and puts them after the `#`
of the invite link (`face.chiranjitkarmakar.com/kmtp-wqrs-bhdz#k=…`). Browsers never send that
part to a server. Each app gives the key to LiveKit's frame encryption (AES-GCM in a Web
Worker), which encrypts every audio and video frame and every in-call message before it
leaves the device. LiveKit forwards frames it cannot decrypt. Resetting the invite link makes
a new key: the host's app sends it to everyone present inside the encrypted call, then
everyone switches; anyone removed earlier is left with a dead key. The server stores only
"this room is encrypted", so a guest arriving without the key is told to open the full link.

## Known limits (accepted, documented in `THREAT_MODEL.md` I4)

- **The web app is trusted.** Our server delivers the code that handles the key. A compromised
  deployment could leak it. This is inherent to browser-based E2EE.
- **The link is the key.** Anyone the link is forwarded to can join and decrypt. Chat apps,
  browser history and synced tabs keep it. Waiting room approval and link reset are the controls.
- **Removing someone isn't enough on its own.** They keep the key they had until the host
  resets the link. The "Removed" notice already says to reset the link.
- **Metadata stays visible** to LiveKit and Vercel: when, how long, IP addresses, data volume,
  number of participants.
- **No safety numbers.** Participants can't compare a code to prove nobody swapped the key.
  Possible later.
- **Audio redundancy (RED) is off under E2EE** (LiveKit's rule). Opus FEC and DTX stay on.
  Expect slightly less loss resilience on very lossy links.
- **Calls created before this release** are not end-to-end encrypted; they end within 4 hours
  of the deploy.

## Not yet verified

- Encrypted calls with **Safari on iPhone** (Playwright's Safari engine has no WebRTC on Windows,
  so only the pages around a call are tested with it). The app shows "This browser can't join encrypted calls" where frame
  encryption is missing.
- Key rotation with many people on slow phones (a brief picture glitch while keys switch is
  expected).

## Phase 10 additions (2026-12-13)

| What | Found | Fix | Proof |
|---|---|---|---|
| Firefox ↔ Chrome, Firefox ↔ Firefox | Works: picture and sound decode in every direction, also after a key change | — | `browsers.spec.ts` |
| **Encryption failed open** | LiveKit picks its method from the browser's *claimed* name. A Firefox posing as Chrome got no encryption, and LiveKit still reported "encrypted" | Such a browser is refused before joining. In the call, every outgoing track is checked before anything is negotiated; if encryption is missing, the app leaves | `browsers.spec.ts` "a Firefox posing as Chrome is refused…" (also checks that no media packet was sent); `e2ee.test.ts` |
| **An ended room could come back** | Someone whose connection dropped just as the host ended the call reconnected, and LiveKit recreated the room for them alone | The app asks our server after every reconnect; the webhook deletes an ended room that starts again | `call.spec.ts` "someone whose connection drops…"; `webhook.test.ts` |
| **The 4-hour limit didn't end running calls** | Our record expired, but people inside stayed connected | Apps ask for the end when time is up; creating a call also closes overdue rooms | `call.spec.ts` "at the 4-hour limit…"; `rooms.test.ts`. A real 4-hour call has not been run. |

The webhook part runs only on the live site, where LiveKit can reach it: locally it is proven with signed events in unit tests.
