# Technology Stack

Date: 2026-12-05. Status: **proposed (Phase 0).** Versions are the npm `latest` tags checked today [V]. Exact pins are set in Phase 2.

## 1. Decisions

| Layer | Choice | Why | Alternatives rejected |
|---|---|---|---|
| Framework | **Next.js 16.5** (App Router) + **React 19.3** | Pages and short server routes in one deployable unit. First-class on Vercel. Server/client code split is enforced. | Vite SPA + separate API (two deployables, no gain) |
| Language | **TypeScript, strict** | Brief requirement | — |
| Styling | **Tailwind CSS 4.3** | Brief requirement. Zero runtime. Design tokens via CSS variables. | CSS Modules (fine but slower to iterate) |
| Font | **Manrope** via `next/font/google` | Self-hosts the font at build time, so the browser makes no request to Google. Avoids layout shift. | Google Fonts `<link>` (leaks visitor IPs to Google) |
| Media SDK | **livekit-client 2.26** | Official, Apache-2.0. Handles signaling, simulcast, adaptive stream, dynacast, reconnection, E2EE. | Raw RTCPeerConnection (re-implementing an SFU client is forbidden by the brief and error-prone) |
| React bindings | **@livekit/components-react 2.9**, hooks and unstyled primitives only | Saves track and participant subscription bookkeeping. | Its prefab UI and `@livekit/components-styles` (we have our own design system) |
| Server SDK | **livekit-server-sdk 2.20** | Token minting, RoomService (create/delete/remove), webhook verification | Hand-rolled JWT (needless risk) |
| Validation | **zod 4** | Small, typed request validation | Hand-written guards (duplicated logic) |
| Ephemeral store | **Upstash Redis** (REST) + **@upstash/ratelimit** | Works from serverless without a persistent TCP pool. TTL per key. Free tier sufficient for development. | Vercel KV (now Upstash anyway [A]); in-memory (breaks across instances); Postgres (permanent storage, wrong tool) |
| Unit/integration tests | **Vitest 5** | Brief requirement. Fast, TS-native. | — |
| Browser tests | **Playwright 1.65** | Brief requirement. Supports fake media devices in Chromium (`--use-fake-device-for-media-stream`) [A] | — |
| Lint | **ESLint 10** + Next config | Brief requirement | — |

**TypeScript version note [V/A]:** npm `latest` is now **TypeScript 7.0** (the native Go port). Next.js and typescript-eslint support for 7.0 is **not verified**. In Phase 2, use the newest TypeScript that Next 16.5 and typescript-eslint officially support, and record the reason.

## 2. SFU / media infrastructure comparison

| Option | License | Ops effort | Cost | Privacy | Fit |
|---|---|---|---|---|---|
| **LiveKit Cloud** | Proprietary service on top of Apache-2.0 server | None | Build $0 (5,000 participant-min/mo, 100 concurrent, 50 GB) [V]. Ship from $50/mo [V]. | Media deleted after delivery. **Telemetry kept up to 60 days, LiveKit is controller, US processing** [V]. | Fastest path. Global edge. TURN included [A, not on pricing page]. |
| **Self-hosted LiveKit** (VPS) | Apache-2.0 [V] | Medium: VPS, TLS, firewall/UDP ports, TURN/TLS on 443, upgrades, monitoring | VPS ≈ $10–40/mo plus bandwidth [A, depends on provider] | **Full control.** We decide what is logged. | Same SDKs. Switching = changing the URL and keys. |
| mediasoup | ISC | High: it is a library, we would build signaling, rooms and reconnection | VPS | Full control | Too much custom infrastructure for this brief |
| Janus | GPL-3.0 | High | VPS | Full control | Copyleft and C plugin model. Weaker JS client story. |
| Jitsi Videobridge | Apache-2.0 | High (whole Jitsi stack) | VPS | Full control | Built around Jitsi's own app. Heavy to embed. |

**Recommendation:**
- **Development and early phases (3–8): LiveKit Cloud Build (free).** No ops, so the time goes into the product. Free usage covers roughly 5,000 participant-minutes a month, e.g. about 20 one-hour calls with 4 people.
- **Production: self-hosted LiveKit** if the privacy promise is to be strongest, because LiveKit Cloud keeps 60 days of telemetry as its own controller. The SDKs are identical, so this choice does not block anything now. **You decide this before Phase 10.**

A small free-tier quota is a real constraint: a 10-person, 1-hour test uses 600 of the 5,000 minutes.

## 3. Hosting requirements

| Item | Requirement |
|---|---|
| Vercel | Next.js app and route handlers on the **Node.js runtime** (the server SDK uses Node crypto [A]). Env vars set as encrypted secrets. Preview deployments use separate LiveKit keys. **[A] Hobby plan is non-commercial**: confirm before any commercial launch. Runtime logs kept 1 h (Hobby) / 1 day (Pro) [V]. |
| LiveKit (self-host, later) | Public IP. TLS cert (domain). Ports: 443/TCP (TURN/TLS), 7881/TCP (RTC over TCP), UDP range or single mux port, 3478/UDP (TURN) [A, confirm against LiveKit deployment docs in Phase 4/10]. Region close to users. Prometheus metrics optional. |
| Redis | Upstash free (1 DB, 500K commands/month, 250 MB [V]). Every key has a TTL. Persistence and backups on the free tier are **unverified**: documented in `DATA_RETENTION.md` (Phase 1). |
| DNS / TLS | Vercel handles the app domain. The LiveKit domain needs its own certificate if self-hosted. |
| GitHub | Public repo `gitussr/hf` [V]. Branch protection, Dependabot, secret scanning, CI running lint, typecheck, test and build. |

## 4. Costs (summary)

| Item | Dev | Production (estimate) |
|---|---|---|
| Vercel | $0 (Hobby) | $20/user/mo (Pro) if commercial [A] |
| LiveKit | $0 (Cloud Build) | $50+/mo (Cloud Ship) **or** ≈$10–40/mo VPS + bandwidth (self-host) [A] |
| Upstash | $0 | $0 → pay-as-you-go $0.2/100K commands [V] |
| Domain | — | ≈$10–15/yr [A] |

No paid dependency is used without your approval. Nothing above requires payment for Phases 2–8.
