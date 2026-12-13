# Release checklist

For every release that touches calls, joining, security or the server. Text-only changes need sections 1 and 4.

## 1. Before merging

- [ ] `npm run lint && npm run typecheck && npm test && npm run build`
- [ ] `npm audit --omit=dev`: no High or Critical
- [ ] Dependencies changed? `npm run licenses` and commit `public/licenses.txt`
- [ ] Legal words changed? Bump `version` and `effective` in `src/lib/legal.ts`
- [ ] No claim in the app is stronger than `SECURITY.md` §1 allows

## 2. Calls

Use a copy of `.env.cloud.local` without the two `UPSTASH_` lines, so tests don't use up the live site's limits. The app allows 10 new calls per hour per address, so run these one at a time; each starts its own fresh server:

```bash
npm run build
node --env-file=.env.test.local node_modules/@playwright/test/cli.js test call.spec.ts legal.spec.ts
node --env-file=.env.test.local node_modules/@playwright/test/cli.js test security.spec.ts
node --env-file=.env.test.local node_modules/@playwright/test/cli.js test browsers.spec.ts
```

- [ ] `call.spec.ts`, `legal.spec.ts`
- [ ] `security.spec.ts`
- [ ] `browsers.spec.ts` (Firefox with Chrome; first time: `npx playwright install firefox webkit`)
- [ ] Grid, encryption or LiveKit version changed? The load tests in `PERFORMANCE.md`
- [ ] `livekit-client` updated? Run `browsers.spec.ts` above all: our check that encryption is attached reads a mark inside that library (`src/components/room/e2ee.ts`)

## 3. Real phones

Automated tests use fake cameras and can't replace this.

- [ ] Android Chrome with a computer: see, hear, switch camera, lock the phone and come back
- [ ] iPhone Safari with Android Chrome: the same, and no "can't join encrypted calls"
- [ ] One phone moves from Wi-Fi to mobile data during the call
- [ ] Add to home screen, then open from the icon

## 4. After merging

- [ ] Vercel shows the new deployment as Ready, and CI on `main` is green
- [ ] Make one short call on https://face.chiranjitkarmakar.com from two devices and end it
- [ ] `npm run ops` shows no call left behind
- [ ] Something wrong? Roll back first (`RUNBOOK.md`), find the cause afterwards

## 5. Before a public launch (once)

- [ ] iPhone Safari call tested (section 3). **Not done: no iPhone available yet.**
- [ ] A call of 9 to 12 people on their own internet connections (`PERFORMANCE.md` explains why this PC can't prove it)
- [ ] privacy@howdy.chiranjitkarmakar.com receives mail (send one, see it arrive)
- [ ] A lawyer has reviewed the "Needs legal review" notes, and the notes are removed
- [ ] Plans fit the expected use: Vercel Hobby is for non-commercial use; LiveKit's free plan stops at 5,000 minutes a month
- [ ] LiveKit's data processing agreement is signed (`DATA_RETENTION.md` §6)
