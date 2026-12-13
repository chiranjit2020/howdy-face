# Data Retention

Date: 2026-12-05. What exists, where, and for how long. Split into what **HowdyFace** controls and what **providers** keep.
Labels: **[V]** verified in our code or the provider's documentation (sources at the end), **[A]** not yet verified.

## 1. What HowdyFace never creates

No recordings, no transcripts, no chat history, no participant lists, no accounts or profiles, no analytics or tracking scripts, no cookies.

## 2. Data HowdyFace holds (application level)

Stored in Upstash Redis (Mumbai). Every key has a TTL, so nothing outlives its purpose even if a cleanup step fails.

| Data | Contents | Personal? | Deleted when |
|---|---|---|---|
| Room record `hf:room:{id}` | Random room ID, mode, admission setting, SHA-256 of the invite and host secrets, timestamps | No | Host ends the room, LiveKit reports the room finished (webhook), or at most **4 h** after creation (TTL) |
| Ended marker `hf:ended:{id}` | Only the room ID, so old links show "ended" | No | **24 h** TTL |
| Join request `hf:req:{room}:{id}` (waiting room) | Display name, random request ID, hash of its secret, status | **Yes** (a name the person typed) | Collected after the host's answer, cancelled, **30 s** after the guest's last check-in, or **10 min** at most; an unanswered admit/decline lapses after **60 s** |
| Request index `hf:reqs:{room}` | Request IDs only | No | Pruned as requests lapse; **4 h** TTL |
| Host-away marker `hf:hostgone:{room}` | A timestamp | No | Cleared when the host is back or the room ends; **4 h** TTL |
| Rate-limit counters `hf:rl:*` | HMAC of the IP address (not the IP), a count | Pseudonymous | End of the window (**1 min – 1 h**) |

Display names otherwise exist only in the browsers of the people in the call. Since D10 (Phase 5) they are not put in LiveKit tokens: each app tells the others its name as an in-call data message, which LiveKit relays like media but does not record as a participant name.

## 3. Data providers keep (outside our control)

| Provider | What it sees | Retention | Notes |
|---|---|---|---|
| **LiveKit Cloud** (media server) | Live audio and video while routing it, **end-to-end encrypted** since Phase 9 (LiveKit relays frames it cannot decrypt; the key is never sent to it); room IDs; random participant identities (no display names since D10); IPs; connection quality | Session events kept **60 days** [V]. Session list shows 14 days by default, API up to 45 days [V]. Retention of identity fields in session analytics not documented [A]. Agent observability (transcripts, recordings) **disabled** on our project, and in any case 30 days [V]. Analytics stored in the **EU** region we chose [V]. | Media itself is not stored unless recording/egress is used, which HowdyFace never calls [A: confirm in LiveKit DPA]. |
| **Vercel** (website and API) | IPs, request paths (contain the room ID, never secrets), timing | Runtime logs **1 hour (Hobby) to 1 day (Pro)** [V, previous audit]. Edge and firewall metadata retention [A]. | We log no names, secrets or IPs ourselves. |
| **Upstash** (Redis) | Our keys from §2 | Every write is persisted to disk (block storage) as well as memory [V]; expired keys disappear with their TTL [A: whether old values remain in backups]. Free tier: no replicas [V]. Free databases are **archived after 30 days of inactivity** [V], which also backs up their data. | Hashes and random IDs only, plus 2-minute pending names. |
| **Cloudflare** (DNS only) | DNS lookups for the domain | Per Cloudflare policy [A] | Not in the traffic path (DNS-only record). |
| **GitHub** | Source code only | — | No user data. |

## 4. Room lifecycle and cleanup

Cleanup never depends on a browser behaving well:

1. **Host ends the room** → LiveKit room deleted, everyone disconnected, Redis room key deleted, ended marker written.
2. **Everyone leaves** → LiveKit closes the room **2 min** after the last person leaves (or after 10 min if nobody ever joined) and sends `room_finished` → our webhook deletes the Redis keys.
3. **The call reaches 4 h** → the Redis record expires; people's apps ask the server, which deletes the LiveKit room. Creating any new call also closes rooms past the limit.
4. **Webhook lost, server crashed, anything else** → Redis TTLs delete everything within **4 h** at most, and LiveKit's empty timeout still closes the room.
5. Join tokens last 2 minutes. If someone reconnects into a room that has ended, LiveKit recreates it and our server deletes it again.

## 5. What we can honestly tell users

> HowdyFace doesn't record or save your calls, and it doesn't keep a list of who joined. Room data is deleted when the call ends, and after 4 hours at the latest. Calls are end-to-end encrypted: they pass through our video provider, LiveKit, which can't see or hear them, which keeps technical connection records (not your display name) for up to 60 days.

## 6. Open items

- [A] LiveKit Cloud: retention of participant names and IPs in session analytics; sign LiveKit's DPA. Decision D10, done in Phase 5: display names are no longer sent to LiveKit as participant names.
- [A] Upstash: whether backups keep values of expired keys, and for how long.
- [A] Vercel: edge/firewall log retention on our plan.

## Sources

- LiveKit Cloud analytics and sessions API: https://docs.livekit.io/cloud/analytics/ , https://docs.livekit.io/reference/api/projects/sessions/ , https://docs.livekit.io/reference/developer-tools/livekit-cli/analytics/
- LiveKit agent observability retention: https://docs.livekit.io/deploy/observability/insights/
- Upstash durability and FAQ: https://upstash.com/docs/redis/features/durability , https://upstash.com/docs/redis/help/faq , https://upstash.com/docs/redis/features/backup
- Vercel request headers (X-Forwarded-For overwritten): https://vercel.com/docs/headers/request-headers
