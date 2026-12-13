# Performance (Phase 8)

What HowdyFace does on weak networks, and what was measured. Every number below was **observed**
on 2026-12-08 from one Windows PC on home broadband (India) to LiveKit Cloud, with two headless
Chromium browsers and Chromium's fake camera. They show behaviour, not guarantees: real phones,
real cameras and real mobile networks will give different numbers.

## What is built

| Area | How | Where |
|---|---|---|
| Simulcast | Every camera sends 3 sizes: 1280×720 @ 24 fps / 1.2 Mbps, 640×360 @ 20 fps / 400 kbps, 320×180 @ 15 fps / 100 kbps. The server forwards each viewer the largest one their link carries. | `src/components/room/roomOptions.ts` |
| Adaptive stream | Each viewer subscribes only to visible tiles, at the size they are drawn. | same |
| Dynacast | A size nobody is watching stops being encoded (saves the sender's uplink and battery). | same |
| Audio protection | Opus with DTX (silence costs almost nothing) and in-band FEC. RED (redundant audio packets) is configured but LiveKit switches it off under end-to-end encryption (Phase 9). Cameras drop sharpness before frame rate. | same |
| Voice-only state (receiving) | When the server pauses someone's video because your link can't carry it, their tile shows initials and "Weak connection, voice only" instead of a frozen frame. | `VideoStage.tsx` |
| **Audio first (sending)** | If your own link stays very weak for 8 s (LiveKit says *lost*, or *poor* with ≥10% of your packets lost, ≥15% incoming loss or ≥700 ms round trip), your camera pauses so the bandwidth carries your voice. After 15 s of a good link it comes back by itself. A camera you switched off is never touched; switching it back on during a pause wins, and it isn't paused again for 2 minutes. | `src/features/network/audioFirst.ts`, `useNetwork.ts` |
| **Connection panel** | Tap the call time (or status) in the top corner: signal, round trip, packet loss in/out, jitter, sending and receiving rate with picture size and frame rate, route (direct or relayed, UDP/TCP/TLS), reconnect count. Route **types** only, never IP addresses. Computed in the browser every 2 s; nothing is sent anywhere. | `ConnectionPanel.tsx`, `src/features/network/stats.ts` |
| Reconnection | LiveKit's bounded reconnect (signal resume, then full reconnect), shown as "Reconnecting…". Each attempt is counted in the panel. | `CallView.tsx`, `useNetwork.ts` |

## Measured

### Normal broadband (both browsers on the same PC)

From the connection panel in a two-person call after the layers ramp up:

| | Value |
|---|---|
| Round trip to LiveKit Cloud | 28–51 ms |
| Packet loss | 0% in, 0% out |
| Jitter | 2–14 ms |
| Sending | ~1.2–1.3 Mbps (all three sizes together, plus audio), top size 1280×720 @ 20 fps |
| Receiving | ~0.7–0.95 Mbps at 1280×720 @ 20 fps once ramped up |

Video starts on the smallest size and climbs over ~10–20 s as the link proves itself
(320×180 → 640×360 → 1280×720), so nobody's first seconds stall.

### Slow link (server-side simulation)

Windows has no simple way to shape WebRTC's UDP traffic for a browser, and Chrome's DevTools
throttling does not apply to WebRTC. Instead the test asks LiveKit to treat the viewer's link as
N bits per second (`simulateScenario("subscriber-bandwidth", N)`), which drives the server's real
layer selection.

| Simulated viewer link | Seen by the viewer |
|---|---|
| Real network | 640×360 → 1280×720, 0.3–0.95 Mbps |
| 40 kbps | 320×180 @ 3–8 fps, 105–125 kbps total (smallest layer + audio). Voice kept playing. |
| Back to real network | 1280×720 @ 21 fps within ~10 s, ~0.9 Mbps |

LiveKit Cloud kept forwarding the smallest layer under this simulation rather than pausing video,
so the "voice only" tile could not be triggered this way. It appears when the server pauses video
on a really congested link.

### Restricted networks

| Case | How tested | Result |
|---|---|---|
| TURN relay only (direct media blocked) | Guest browser allowed relay candidates only (`localStorage["hf:relay"]="1"`) | Works. Route "Relayed (UDP)", 33–51 ms round trip, 0% loss, both videos playing. |
| UDP blocked | LiveKit's `force-tcp` scenario: media drops and comes back over TCP | Works. One reconnect, route "Direct (TCP)", 28–45 ms round trip, back to 1280×720 within ~15 s. |
| TURN over TLS on port 443 | LiveKit's `force-tls` scenario | **Not verified.** LiveKit Cloud reconnected over UDP instead. Needs a real network that allows only port 443 (some offices, hotels). |

### Load (Phase 10, 2026-12-13)

| Test | Result |
|---|---|
| **Full meeting:** 12 real browsers, encrypted, on the LAN build (small test picture, 160×120 at 10 fps) | All 132 pairs see and hear each other at 10 fps, 0% loss. Joining takes 0.5 s (median), 1.8 s at worst. The 13th person is told "This call is full". |
| **Broadcast:** 45 simulated viewers and 2 real ones, through LiveKit Cloud | 0% loss for the simulated viewers; the real ones kept 1280×720 at ~20 fps while the crowd joined |
| **Meeting through LiveKit Cloud, everyone behind this one home connection** | Perfect up to 8 people; from 10, half the packets are lost |

The last row is about sharing one connection, not about HowdyFace: LiveKit's own load tool loses packets in the same way without our app, and two 8-person rooms that are each perfect alone both fail when run together. Where exactly the limit sits (router, provider, or LiveKit per address) isn't known. It does mean **many people on one Wi-Fi may have trouble**, and that a 9 to 12 person call from separate connections still needs a real test.

Not tested: more than 47 viewers (the free plan allows 100 connections in total, shared with live calls) and twelve full-size cameras.

```bash
npm run build
HF_LOAD=1 npx playwright test load.spec.ts            # full meeting, LAN build
HF_LOAD=1 HF_LK=/path/to/lk node --env-file=.env.test.local node_modules/@playwright/test/cli.js test load.spec.ts   # broadcast
```

`lk` is LiveKit's command line tool (github.com/livekit/livekit-cli, 3.0.1 used here). The broadcast uses about 80 LiveKit minutes.

### Resource use (two-person call, the host's page)

| | Value |
|---|---|
| JavaScript downloaded, home page | 141 KB (compressed) |
| JavaScript downloaded, call page | 352 KB (compressed; most of it is the LiveKit client) |
| Main thread busy during the call | 1.9–2.3% (scripting 0.5–0.8%), sampled over 30 s |
| JS heap | ~8 MB |
| DOM nodes | 883 |

Video encoding and decoding happen outside the page's main thread, so these numbers say the
interface itself adds almost nothing. They don't measure the camera encoder's CPU or battery use,
which only a real phone can show.

## How to repeat

```bash
npm run build
# Uses LiveKit Cloud; drop the UPSTASH_ lines from a copy of .env.cloud.local to keep test
# calls out of the live site's rate limits.
node --env-file=<copy of .env.cloud.local> node_modules/@playwright/test/cli.js test
HF_MEASURE=1 node --env-file=<copy> node_modules/@playwright/test/cli.js test measure   # resource numbers
```

The tests print the panel's numbers (`TURN relay:`, `Slow link, …:`, `UDP blocked:`).

## Testing aids

Two switches, read only by the browser that sets them, nothing on the server:

- `localStorage["hf:relay"] = "1"`: all media through LiveKit's TURN relay.
- `localStorage["hf:debug"] = "1"`: puts the call's LiveKit `Room` on `window.hfRoom`, so a test can call `simulateScenario`. It gives that browser nothing it couldn't already do with its own connection.

## Still to check on real devices

- A real weak mobile signal (one bar, a lift, a moving train): does the audio-first pause trigger, and does the camera come back?
- The "voice only" tile on a genuinely congested link.
- TURN over TLS on a port-443-only network.
- Camera encoder CPU, heat and battery over a 20-minute call on a mid-range Android phone and an iPhone.
