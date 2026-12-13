# HowdyFace

Private, temporary video calls in the browser. No account, no recording; the room is deleted when the call ends. Live at **https://face.chiranjitkarmakar.com**.

| Read | For |
|---|---|
| `RUNBOOK.md` | Operating the live site: reports, outages, rollback, keys |
| `RELEASE_CHECKLIST.md` | What to test before and after a release |
| `SECURITY.md`, `THREAT_MODEL.md`, `SECURITY_TEST_PLAN.md`, `DATA_RETENTION.md` | Security and privacy |
| `PERFORMANCE.md` | Weak networks, load tests, measurements |
| `ARCHITECTURE.md`, `TECH_STACK.md`, `DEPENDENCY_AUDIT.md`, `IMPLEMENTATION_ROADMAP.md` | Design and history |

## What works

- Create a **Meeting** (everyone talks) or **Broadcast** (only the host publishes, others watch) room.
- Short invite link, e.g. `face.chiranjitkarmakar.com/kmtp-wqrs-bhdz`, which shows a HowdyFace card in chat apps. Share or copy it from the call, or type the code on the home page.
- Pre-join: camera preview, mic and camera toggles, name, clear permission and device errors.
- Call: adaptive grid (portrait-aware), active-speaker ring, mute indicators, mic/camera/screen-share (where the browser supports it), full screen, "tap to enable sound" for autoplay-restricted browsers, screen wake lock, connection/reconnecting status.
- Host: let people in one by one (waiting room), reset the invite link, remove someone, **End call for everyone**. Ended rooms reject their old links.
- Rooms close 2 minutes after becoming empty, and in any case after 4 hours, with a warning 5 minutes before.
- Installs to the home screen. Nothing is cached on the device.
- End-to-end encryption: the call key is made in the host's browser and travels only after the `#` of the invite link. Resetting the link rotates the key. A browser that can't encrypt is refused, and the app leaves the call if encryption fails to attach.
- Simulcast (180p/360p/720p), adaptive stream, dynacast, Opus DTX (RED is off under E2EE).
- Weak networks: your camera pauses on a very weak link so your voice gets through, and comes back when the link recovers. Tap the call time for connection details (round trip, loss, rates, route). Measurements in `PERFORMANCE.md`.

## Run it with the cloud services (LiveKit Cloud + Upstash)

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
npm run ops              # live calls right now (RUNBOOK.md)
```

## Run it on your own network (no cloud)

One computer runs everything, and devices on the same Wi-Fi join through their browsers. Rooms and limits live in memory, so a restart forgets them.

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

## Known limits

- Screen sharing isn't available in iOS browsers, and full screen is limited there.
- A website can't reliably stop people from recording their own screen.
- Calls between iPhone Safari and other browsers haven't been tested on a real iPhone yet.

## Checks

```bash
npm run lint && npm run typecheck && npm test   # unit tests
npm run test:e2e                                # real browsers with fake cameras, on the LAN build
```

Call tests against the cloud, other browsers and load: `RELEASE_CHECKLIST.md`.
