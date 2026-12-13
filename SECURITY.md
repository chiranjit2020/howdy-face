# Security

Date: 2026-12-05. How HowdyFace is secured, and the rules every change must follow. Threats and their controls are in `THREAT_MODEL.md`; what is stored and for how long is in `DATA_RETENTION.md`.

## Reporting a problem

Email the maintainer (address to be published on the site with the Terms, decision D12). Please do not open a public GitHub issue for a vulnerability while the repo is public.

## 1. Guarantees we make, and do not make

| We say | We do not say |
|---|---|
| Calls are **end-to-end encrypted**: audio, video and in-call messages (names) are encrypted in your browser with a key that only travels inside the invite link, so neither HowdyFace's server nor LiveKit can see or hear the call. | "Nobody but the people you invited can ever see it." Anyone holding the full link holds the key; and the app's code comes from our server, which you have to trust as with any web app. Connection metadata (when, how long, IPs, how much data) is still visible to the providers. Calls made before 2026-12-08 were encrypted in transit only. |
| HowdyFace **does not record, transcribe or store** calls, chats or participant lists. | "No data is ever kept anywhere." Providers keep operational metadata (see `DATA_RETENTION.md`). |
| Links are **unguessable**, and ended rooms cannot be reopened. | "Only the people you invited can join." Anyone with a forwarded link can, until the host rotates it or uses approval. |

## 2. Secrets and credentials

| Secret | Where it lives | Who sees it | Lifetime |
|---|---|---|---|
| `LIVEKIT_API_SECRET`, `LIVEKIT_API_KEY` | Vercel env (server-only), local `.env.cloud.local` | Server code only | Until rotated |
| `UPSTASH_REDIS_REST_TOKEN` | Same | Server code only | Until rotated |
| `RATE_LIMIT_HMAC_KEY` | Same | Server code only | Until rotated (rotating resets counters, harmless) |
| Invite code (12 letters, ~54-bit) | The short link path `/kmtp-wqrs-bhdz`, POST body; server stores SHA-256 only. Links made before 2026-12-06 carried a 256-bit secret in the fragment `#i=…`; those still work until their rooms end | Everyone invited | Until rotated or the room ends (4 h at most) |
| Host secret (256-bit) | Creator's `sessionStorage`, private host link `#h=…`; server stores SHA-256 only | Host only | Until the room ends |
| LiveKit join token (JWT) | Browser memory | That participant | 2 minutes to join, refreshed by LiveKit while connected |

Rules:
- Never put a secret in a `NEXT_PUBLIC_` variable, a query string, a log line, an error message or a commit.
- Every file under `src/server/` imports `server-only`.
- The repo is **public**: a committed secret is a leaked secret. Rotate it in the provider console, then update Vercel.
- `.env*` files are git-ignored (except `.env.example`), and CI runs a secret scan on every push.

## 3. Authorization rules (enforced on the server)

1. The role comes from **which stored hash the presented secret matches**: host secret → host; invite secret → participant (meeting) or viewer (broadcast). Never from the request body.
2. Tokens grant one room, one server-made identity, and only the permissions of that role. No token ever has `roomAdmin`.
3. Host actions (remove, end, rotate, admit) are route handlers that check the host secret, then call LiveKit's server API.
4. Unknown room and wrong secret return the **same** response.
5. Every request body is a strict zod schema; unknown fields are rejected.
6. State-changing routes require `Origin` equal to `Host` and `Content-Type: application/json`. No cookies are used.

## 4. Rate limits (shared in Redis across all Vercel instances; `src/server/rate-limit.ts`)

Per-IP limits key on an HMAC of the IP (the raw IP is never stored). Fixed windows: one atomic `EVAL` (INCR, and set the expiry on the first hit).

| Action | Per IP | Global | Redis commands per request |
|---|---|---|---|
| Create room | 10 / hour | 300 / hour; 50 live rooms at once (counted on LiveKit, no Redis cost) | 3 |
| Join attempt | 30 / 10 min | — | 4 (failed-join check, limit, room read, ended check on miss) |
| Failed join (wrong secret) | 10 / 10 min, then 429 for all joins from that IP | — (a per-room counter would let attackers lock out real guests) | +1 |
| Host action | 60 / min | — | 2–3 |
| LiveKit webhook (`room_finished`) | — (signed) | — | 1 pipeline |
| Waiting-room poll (Phase 5) | 1 every 3 s, max 2 min | — | ~2 |

Budget check: 500K commands/month ≈ 16K/day ≈ 5,000 room creations or 4,000 joins a day before the free tier runs out. Upstash's console has no configurable usage alert on the free tier, so usage is checked by hand until an in-app check is built (Phase 8).

## 5. HTTP security headers

| Header | Value |
|---|---|
| `Content-Security-Policy` (pages, `src/proxy.ts`) | `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'` (fresh per request); `style-src 'self' 'unsafe-inline'`; `connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud`; `object-src 'none'`; `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'` |
| `Content-Security-Policy` (API) | `default-src 'none'; frame-ancestors 'none'` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (Vercel serves HTTPS only) |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(self), microphone=(self), display-capture=(self), geolocation=()` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Cache-Control` on API | `no-store` |
| CORS | None emitted: same-origin only |

## 6. Infrastructure settings that are part of security

- **Cloudflare DNS for `face.chiranjitkarmakar.com`: CNAME to Vercel, DNS-only (grey cloud).** A proxied record would hide real client IPs from Vercel and break per-IP rate limits, and would add another party that sees the traffic.
- **LiveKit Cloud project `howdy-face`:** analytics region EU (Frankfurt), agent observability **off**, one dedicated server API key (the default key is gone). Webhook `https://face.chiranjitkarmakar.com/api/livekit/webhook`, signed with that key.
- **Upstash database `howdy-face`:** separate account from Howdy's production database, Mumbai region, eviction off, free tier.
- **Vercel:** project `howdy-face`, function region `bom1` (Mumbai) next to Redis; the six server variables exist only in Production and are Sensitive. Preview deployments get **no** keys, so a pull request can never reach the real LiveKit or Redis.
- **Deploys:** the Vercel GitHub app has access to this repo only among HowdyFace's; merging to `main` deploys production. `.vercelignore` keeps `.env*` and LAN files out of CLI uploads.
- **GitHub:** branch protection on `main` (PR + passing CI); secret scanning with push protection. Dependabot alerts: on. Automatic security pull requests: off.

## 7. Release gate

A release is blocked while any of these is open:
- a High or Critical finding in `THREAT_MODEL.md` marked "Step 2" or earlier and not built;
- `npm audit --omit=dev` reports High or Critical;
- a secret is found in the repo history;
- a claim in the UI is stronger than §1 allows.
