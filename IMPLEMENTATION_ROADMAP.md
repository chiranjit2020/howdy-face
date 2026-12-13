# Implementation Roadmap

Date: 2026-12-05. Each phase ends with lint, typecheck, tests and build, a report, and **your approval** before the next phase starts.

## Phases

| # | Phase | Main outputs | Exit criteria (verified, not assumed) | Needs from you |
|---|---|---|---|---|
| 0 | Audit (this) | 5 docs | You approve the architecture | Answers to the Open Decisions below |
| 1 | Security architecture | `THREAT_MODEL.md`, `SECURITY.md`, `DATA_RETENTION.md` | Every trust boundary has listed threats and controls. Rate-limit table. Retention table per provider, with sources. | — |
| 2 | Foundation | Next.js app, Tailwind tokens, Manrope, `Button` (primary 3D yellow / secondary / destructive), ESLint, Vitest, Playwright, `.env.example`, `.gitignore`, CI workflow, security headers | `npm run lint && typecheck && test && build` pass. First commit pushed on a feature branch. Branch protection on. | GitHub push permission, license choice |
| 3 | Browser media prototype | Device and permission module (all error cases), local preview, **in-page loopback** RTCPeerConnection with `getStats` readout, notes on ICE/TURN behaviour | Unit tests for error mapping. Playwright with fake devices. Manual run on Chrome, Firefox, Safari. | Test devices (phone) |
| 4 | SFU integration | LiveKit Cloud project, token route, room connect/publish/subscribe, participant events, reconnect state machine | Two real browsers in one room. Disconnect/reconnect observed and documented. Token tests. | LiveKit Cloud account + keys (free) |
| 5 | Ephemeral room system | Room create, invites (fragment), admission queue, host actions, rotation, webhooks, TTL cleanup, Redis wrapper, rate limiting | Integration tests: unauthorised join, expired/rotated invite, removal, termination, webhook-lost TTL cleanup | Upstash account + token (free) |
| 6 | Main UI | Landing, create, pre-join, call grid, controls, host panel, waiting, ended | Playwright flows. Manual multi-person call. | — |
| 7 | Mobile | `100dvh`/safe-area layout, fullscreen, wake lock, orientation, touch targets | Real iOS Safari + Android Chrome sessions, results documented | iPhone + Android access |
| 8 | Performance | Simulcast layers, adaptive stream, dynacast, audio-first fallback, diagnostics panel, bundle analysis | Throttled-network tests (Chrome DevTools / OS-level shaping) with observed numbers. TURN-only test. | — |
| 9 | Security verification | Authorisation/isolation tests, header and secret checks, dependency audit, **E2EE evaluation + implementation if viable**, `SECURITY_TEST_PLAN.md` | All high/critical issues closed or explicitly accepted by you | E2EE go/no-go |
| 10 | Production readiness | Production infra (Cloud or self-hosted LiveKit), env config, runbook, release checklist, load test | Multi-participant and cross-browser matrix passed. Privacy behaviour verified. | Hosting/plan decisions, domain |

### 2026-12-05: LAN prototype built ahead of Phases 1–5 (at the user's request)

A working local-network prototype now exists (see `README.md`). It uses the **planned** stack and boundaries: Next.js route handlers mint short-lived LiveKit tokens, roles are server-derived, secrets are fragment-only and hashed, and LiveKit is the SFU. Production can therefore build on it rather than replace it. What it deliberately simplifies:

- Self-hosted LiveKit on the same machine, with signaling proxied over one self-signed HTTPS origin (`server.mjs`).
- In-memory store and rate limits behind an `EphemeralStore` interface (to be swapped for a shared TTL store).
- No waiting room, invite rotation, diagnostics or E2EE.

The phases below still apply. Phases 2–4 shrink to hardening and filling gaps (CI, branch protection, Vercel deployment path) rather than building from scratch.

### 2026-12-08: Phase 8 built

Connection panel (tap the call time), audio-first fallback for your own camera, reconnect count, and browser tests for a TURN-relay-only call, a UDP-blocked network (TCP reconnect) and a simulated slow viewer link. Numbers and what is still unverified (TURN over TLS, real weak mobile signal, phone CPU/battery): `PERFORMANCE.md`.

### 2026-12-08: Phase 9 built

End-to-end encryption (key in the invite fragment, key rotation on link reset, "open the whole link" for keyless codes), HTTP-level authorisation and room-isolation tests, CSRF check, cleanup check against LiveKit, secret checks on the browser bundle and the git history, dependency audit. Results: `SECURITY_TEST_PLAN.md`.

### 2026-12-13: Phase 10, what can be done without an iPhone

Cross-browser call tests (Firefox with Chrome), a full 12-person meeting, a broadcast with 45 simulated viewers, operator tool (`npm run ops`), `RUNBOOK.md`, `RELEASE_CHECKLIST.md`, open-source notices (`/licenses.txt`). Testing found and fixed three problems: encryption that could fail silently, an ended room that could come back, and a 4-hour limit that didn't end running calls (`SECURITY_TEST_PLAN.md`). Still open before a public launch: `RELEASE_CHECKLIST.md` §5.

### Adjustment to the brief, with reason

**Phase 3 "two browser participants" uses a loopback connection (two peer connections in one page), not a throwaway signaling server.** A temporary P2P signaling service would be discarded in Phase 4 and adds attack surface. A loopback gives the same insight into ICE candidates, DTLS, codecs and `getStats`. Real two-browser testing then happens in Phase 4 through LiveKit. Tell me if you want a real P2P prototype anyway.

## Open decisions (needed before the listed phase)

| # | Decision | My recommendation | Needed by |
|---|---|---|---|
| D1 | License for the public `gitussr/hf` repo | MIT, or keep it private/unlicensed if commercial plans are unclear | Phase 2 |
| D2 | Product name / branding in UI | **Decided 2026-12-05:** HowdyFace, a separate product next to Howdy (like Messenger to Facebook). Links first; "Sign in with Howdy" later. | — |
| D3 | SFU for development | **Decided:** LiveKit Cloud free tier, project `howdy-face` (EU analytics region, observability off) | — |
| D4 | Production hosting | **Website decided 2026-12-08: Vercel** (project `howdy-face`, already live). Media server stays LiveKit Cloud for now: with end-to-end encryption it can't see calls, so self-hosting is no longer needed for privacy, only for cost or limits. Vercel's Hobby plan is for non-commercial use; move to Pro before any commercial use. | — |
| D5 | Ephemeral store | **Decided:** Upstash Redis free tier, own account, database `howdy-face` in Mumbai | — |
| D6 | Room hard lifetime | 4 hours max, closed after 2 min empty | Phase 5 |
| D7 | Host-disconnect behaviour | 2-min grace. Then a meeting continues without host controls and a broadcast ends. | Phase 5 |
| D8 | Max participants (meeting / broadcast) | 12 / 100 (the free-tier concurrency cap is 100) | Phase 5 |
| D9 | Text chat (ephemeral, data channel, never stored) | Out of scope for v1 | Phase 6 |
| D10 | Stop sending display names to LiveKit Cloud (exchange them inside the room only) | Yes, in Phase 5 | Phase 5 |
| D11 | Bot challenge (Cloudflare Turnstile) on room creation | Only if abuse is observed | After launch |
| D12 | Terms, Privacy Policy, grievance contact for HowdyFace | **Built 2026-12-08:** `/terms`, `/privacy`, `/contact` (Grievance Officer), same operator and contact as Howdy (`src/lib/legal.ts`). Before launch: make privacy@howdy.chiranjitkarmakar.com receive mail, and have a lawyer review the "Needs legal review" notes (including the court city). | Before launch |
| D13 | Domain and hosting | **Decided:** `face.chiranjitkarmakar.com` on Vercel (region bom1), Cloudflare DNS-only record; repo `chiranjit2020/howdy-face` (public for now) | — |

## Known risks and technical limitations

1. **E2EE trusts the served web app and the link** (built in Phase 9, see `THREAT_MODEL.md` I4). Signaling metadata is never E2EE [V]. Removing someone cuts them off only after the host also resets the link (key rotation).
2. **Provider retention is outside our control.** LiveKit Cloud keeps telemetry for up to 60 days as controller [V]. Vercel keeps runtime logs for 1 h–1 day by plan [V], and edge/firewall metadata is unverified. "No data kept" can only be claimed about **our application data**.
3. **Free-tier limits:** 5,000 LiveKit participant-minutes and 100 concurrent per month, 500K Upstash commands per month [V]. Admission polling and rate limiting use commands, so this must be monitored.
4. **iOS Safari:** no Fullscreen API for arbitrary elements, background tabs suspend camera and mic, autoplay rules apply [A]. A background call cannot be promised.
5. **Restrictive networks:** UDP-blocked networks need TURN over TLS on port 443. This works on LiveKit Cloud [A]. Self-hosting needs it configured explicitly.
6. **Automated tests cannot prove media quality.** Playwright uses fake devices. Real-device sessions are required and their results will be reported as observed.
7. **Vercel Hobby is non-commercial [A].** A commercial launch needs Pro.
8. **Reusable invite links** can be forwarded. Mitigations are host approval, rotation, caps and expiry. Per-person single-use links are a possible later option.
9. **Public repo:** any committed secret must be treated as leaked.
