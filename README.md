# HowdyFace

Private, temporary video rooms in the browser. This is the **local-network prototype**: one computer runs everything, and phones and laptops on the same Wi-Fi/LAN join through their browsers. Design docs: `PROJECT_AUDIT.md`, `ARCHITECTURE.md`, `TECH_STACK.md`, `DEPENDENCY_AUDIT.md`, `IMPLEMENTATION_ROADMAP.md`.

## Run it

Requirements: Node 20.9+ (tested on 22.18), Windows or Linux, OpenSSL (bundled with Git for Windows), internet for the first setup only.

```bash
npm install
npm run setup:lan      # once: downloads LiveKit server (checksum-verified), makes keys + a 30-day self-signed cert
npm run lan            # builds and starts https://<your-lan-ip>:3443 (LiveKit starts with it)
```

On Windows, allow other devices through the firewall once (Administrator PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\firewall-windows.ps1          # add (Private network, local subnet only)
powershell -ExecutionPolicy Bypass -File scripts\firewall-windows.ps1 -Remove  # undo
```

Then on any device on the same network open `https://<lan-ip>:3443`. The URL is printed at startup.

- **Certificate warning:** the certificate is self-signed, so each device warns once. Choose *Advanced → Proceed* (Chrome/Edge), *Accept the risk* (Firefox) or *Show details → visit this website* (Safari/iOS). HTTPS is required because browsers only allow camera and microphone on secure pages.
- If your IP changes (new network), run `npm run setup:lan` again. Pass an IP to override detection: `npm run setup:lan -- 192.168.1.20`.
- `npm run lan:dev` runs with hot reload for development.

## Run it against the internet services (LiveKit Cloud + Upstash)

Put the keys in `.env.cloud.local` (git-ignored; names in `.env.example`), then:

```bash
npm run dev:cloud        # http://localhost:3000, hot reload
npm run build && npm run start:cloud   # production build on http://localhost:3000
npm run test:e2e:cloud   # two real browsers in a call through LiveKit Cloud
```

`localhost` counts as a secure page, so camera and microphone work without a certificate.

## Production

Live at **https://face.chiranjitkarmakar.com** (Vercel, region `bom1`; Cloudflare DNS-only CNAME). Merging to `main` deploys it. Server keys live only in Vercel's Production environment; preview deployments get none.

```bash
npm run test:e2e:prod    # the same browser tests against the live site
```

## What works

- Create a **Meeting** (everyone talks) or **Broadcast** (only the host publishes, others watch) room.
- Short invite link, e.g. `face.chiranjitkarmakar.com/kmtp-wqrs-bhdz`, which shows a HowdyFace card in chat apps. Share or copy it from the call, or type the code on the home page.
- Pre-join: camera preview, mic and camera toggles, name, clear permission and device errors.
- Call: adaptive grid (portrait-aware), active-speaker ring, mute indicators, mic/camera/screen-share (where the browser supports it), full screen, "tap to enable sound" for autoplay-restricted browsers, screen wake lock, connection/reconnecting status.
- Host: remove participant, **End for all**, with a confirmation step. Ended rooms reject their old links.
- Rooms close 2 minutes after becoming empty (LiveKit), and in any case after 4 hours.
- End-to-end encryption: the call key is made in the host's browser and travels only after the `#` of the invite link. Resetting the link rotates the key.
- Simulcast (180p/360p/720p), adaptive stream, dynacast, Opus DTX (RED is off under E2EE).
- Weak networks: your camera pauses on a very weak link so your voice gets through, and comes back when the link recovers. Tap the call time for connection details (round trip, loss, rates, route). Measurements in `PERFORMANCE.md`.

## Prototype limits (by design, tracked in the roadmap)

| Area | Prototype | Planned |
|---|---|---|
| Room state & rate limits | In process memory (correct only for this single process). A restart forgets rooms. | Shared TTL store (Phase 5) |
| TLS | Self-signed, LAN only | Real certificates (Vercel + LiveKit host) |
| Host approval / waiting room, invite rotation | Not built | Phase 5–6 |
| Removed participants | Can rejoin with the same invite | Rotation/ban (Phase 5) |
| iOS | Screen share unsupported by iOS browsers. Full screen limited. | Phase 7 |

## Checks

```bash
npm run lint && npm run typecheck && npm test   # unit tests
npm run test:e2e                                # two real Chromium browsers with fake cameras, through LiveKit
```
