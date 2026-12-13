# Runbook: operating HowdyFace

What to do when something happens. Services: **Vercel** (website and API), **LiveKit Cloud** (calls), **Upstash** (short-lived room records), **Cloudflare** (DNS), **GitHub** (code).

Run commands in this folder. The operator tool needs the production keys in `.env.cloud.local` (git-ignored). Never paste keys into a chat, an issue or a browser field.

## Every week (5 minutes)

| Check | Where | Act when |
|---|---|---|
| Live calls | `npm run ops` | A call is far older than 4 hours, or close to 50 calls at once |
| LiveKit minutes | LiveKit Cloud → project `howdy-face` → Usage | Over 3,500 of the free 5,000 a month. A one-hour call of four people uses 240. |
| Redis commands | Upstash → `howdy-face` | Over 350,000 of 500,000 a month. The free tier sends no alert. |
| Website | Vercel → `howdy-face` → Logs | Repeated `failed:` lines |
| Dependencies | GitHub → Security, and `npm audit --omit=dev` | Any High or Critical |
| Mail | the inbox behind privacy@howdy.chiranjitkarmakar.com | Any complaint: we promise to acknowledge it within 24 hours |

## Someone reports a call

1. Ask for the call's code (`kmtp-wqrs-bhdz`) and roughly when it happened. Never ask for the part after `#`: it is the call's encryption key.
2. `npm run ops -- end kmtp-wqrs-bhdz`. Everyone is put out at once and the link stops working.
3. "No call has this code" means it is over, or the host replaced the link. There is nothing to look back at: calls are encrypted and never recorded.
4. If someone is in danger, tell them to contact the police (112 in India).

## The site is down or calls fail

Find the failing part first:

| What people see | Likely cause | Do |
|---|---|---|
| The page doesn't open | Vercel or DNS | vercel-status.com. In Cloudflare, `face` must be a CNAME to Vercel with the **grey** cloud. |
| "HowdyFace is having trouble right now" | Upstash or LiveKit unreachable, a monthly limit reached, or a wrong key | `npm run ops` asks both and shows which one fails. Then check Usage on each. |
| The page works but calls never connect | LiveKit | status.livekit.io, then LiveKit → Usage (minutes or the 100 connections used up) |
| "You've started a lot of calls" for many people at once | They share one IP address, or Cloudflare's cloud turned orange | Turn the cloud grey. The limit is 10 new calls per hour per IP. |
| It broke right after a release | The release | Roll back (next section) |

Every limit resets by itself: LiveKit and Upstash monthly, ours within an hour. To get past a monthly limit sooner, move that service to a paid plan.

## Roll back a release

1. Vercel → `howdy-face` → Deployments → the last good one → **Instant Rollback**. It takes seconds. Calls in progress continue: media doesn't pass through Vercel.
2. In Git, revert the bad merge through a pull request. Until you do, the next merge can bring the bug back, and Vercel may not publish new merges automatically after a rollback: check the Deployments page.

## Replace a key (leaked, or someone lost access)

Do it at a quiet time. Update production first, then `.env.cloud.local`.

| Key | Steps | Effect |
|---|---|---|
| LiveKit | LiveKit → Settings → API Keys → create a new one. Put `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in Vercel (Production, Sensitive). Sign the webhook with the new key. Redeploy. Delete the old key. | People in calls may be cut off when the old key is deleted |
| Upstash | Upstash → database → reset the token → `UPSTASH_REDIS_REST_TOKEN` in Vercel → redeploy | New calls and joins fail until the redeploy finishes; running calls continue |
| `RATE_LIMIT_HMAC_KEY` | New random value (command in `.env.example`) → Vercel → redeploy | Rate limits start from zero |

If a key was ever committed, replace it even after removing it: this repository is public.

## Where data is, and when it goes

See `DATA_RETENTION.md`. In short: a room record lasts until the call ends, at most 4 hours; a "this call ended" marker lasts 24 hours. There are no backups to restore and no user data to export. If Upstash loses everything, running calls continue, but hosts lose their controls and links stop working until people start a new call.

Upstash archives free databases after 30 days without use. If the site was quiet that long, open the Upstash console and restore the database.
