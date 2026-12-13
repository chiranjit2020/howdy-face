# Dependency Audit

Date: 2026-12-05. Status: **pre-install review (Phase 0).** Nothing is installed yet.
Version, license and last-publish data come from `npm view` run today [V]. Repository data comes from the GitHub API [V]. Bundle-size and `npm audit` results will be recorded in Phase 2 after install. They are **not** claimed here.

## 1. Runtime dependencies (proposed)

| Package | Version | License | Last publish | Purpose | Direct deps | Notes |
|---|---|---|---|---|---|---|
| next | 16.5.0 | MIT | 2026-12-04 | Framework | — | Core |
| react / react-dom | 19.3.1 | MIT | 2026-12-04 | UI | — | Core |
| livekit-client | 2.26.2 | Apache-2.0 | 2026-12-02 | WebRTC/SFU client | jose, tslib, events, machina, loglevel, sdp-transform, typed-emitter, @livekit/mutex, webrtc-adapter, @livekit/protocol | Unpacked size 17.2 MB (includes all builds and maps; **shipped bundle size is measured in Phase 8**). Load it only on the room route. |
| @livekit/components-react | 2.9.26 | Apache-2.0 | 2026-12-04 | React hooks for tracks/participants | clsx, jose, events, usehooks-ts, @livekit/components-core | Peer dep `@livekit/krisp-noise-filter` is **optional and NOT installed** (Krisp is a proprietary model tied to LiveKit Cloud [A]). Adopt only if its hooks reduce real code. Otherwise drop it. |
| livekit-server-sdk | 2.20.1 | Apache-2.0 | 2026-11-19 | Tokens, RoomService, webhooks (server only) | jose, @livekit/protocol, @bufbuild/protobuf | Server bundle only |
| zod | 4.6.7 | MIT | 2026-10-12 | Input validation | 0 | — |
| @upstash/redis | 1.41.1 | MIT | 2026-12-05 | Ephemeral store client (HTTP) | — | Vendor-specific client. Wrapped behind a small `EphemeralStore` interface so it can be swapped for self-hosted Valkey/Redis. |
| @upstash/ratelimit | 2.2.4 | MIT | 2026-12-05 | Distributed rate limiting | — | Same wrapper |
| server-only | — | MIT [A] | — | Build error if server code reaches the client | 0 | Tiny, maintained by the Next.js team [A] |

LiveKit repos: all Apache-2.0, none archived, all pushed to within the last 3 days [V]. Server 22.5k stars, latest release v1.13.11 on 2026-10-25.

## 2. Dev dependencies (proposed)

| Package | Version | License | Purpose |
|---|---|---|---|
| typescript | see note | Apache-2.0 | Type checking. `latest` is 7.0.2 [V], but Next/ESLint compatibility is unverified, so pick the newest **supported** version in Phase 2. |
| tailwindcss (+ @tailwindcss/postcss) | 4.3.5 | MIT | Styling |
| eslint + eslint-config-next | 10.16.0 | MIT | Lint |
| vitest | 5.1.2 | MIT | Unit/integration |
| @playwright/test | 1.65.2 | Apache-2.0 | Browser tests |

## 3. Explicitly not adding

| Package / service | Reason |
|---|---|
| Animation libraries (framer-motion etc.) | CSS transitions are enough. The brief prefers CSS. |
| State managers (Redux, Zustand) | The state is local to a room session. React state, context and LiveKit's own emitters cover it. |
| UI kits (shadcn, MUI) | A custom design system with a few components. Avoids weight and visual mismatch. |
| Analytics / error SaaS (GA, Sentry, PostHog) | No unnecessary data collection. May be revisited only with explicit approval and a privacy review. |
| `@livekit/components-styles` | Our own styling |
| `@livekit/krisp-noise-filter` | Proprietary/Cloud-tied [A]. The browser's native `noiseSuppression` constraint is used instead. |
| Icon packs | Inline SVG for about 10 icons. Avoids a dependency. |
| `uuid`, `nanoid` | `crypto.randomUUID` / `crypto.getRandomValues` are native |
| `@livekit/egress` / recording | Recording is out of scope by design |

## 4. Licensing summary

Everything proposed is **MIT or Apache-2.0**: permissive, commercial use allowed. Apache-2.0 requires keeping NOTICE and license texts when redistributing, which a web bundle's third-party license file covers. Served at `/licenses.txt`, made by `npm run licenses`; a unit test fails when it is out of date. No copyleft (GPL/AGPL) components. **Note:** if Redis is self-hosted later, Redis 8 has a tri-license including AGPLv3 [A]. Valkey (BSD-3) is the permissive alternative.

## 5. Ongoing controls (from Phase 2)

- Lockfile committed. `npm ci` in CI.
- `npm audit --omit=dev` in CI. High or critical findings block the merge.
- Dependabot (security updates) on GitHub.
- Re-run this audit whenever a dependency is added.
