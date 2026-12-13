import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * Phase 10: the same encrypted call across browser engines. Firefox uses a different way to
 * encrypt frames (script transforms) from the one LiveKit uses in Chromium, so it needs its own proof.
 *
 * Safari: Playwright's WebKit on Windows has no WebRTC at all, so only the pages around a call
 * can be checked with it. Calls on a real iPhone or Mac stay a manual check (RELEASE_CHECKLIST.md).
 */

async function debugPage(ctx: BrowserContext): Promise<Page> {
  // Puts the call's Room on window.hfRoom (see roomOptions.ts), to read media statistics.
  await ctx.addInitScript(() => localStorage.setItem("hf:debug", "1"));
  return ctx.newPage();
}

async function joinAs(page: Page, name: string) {
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.locator('[data-connection="connected"]')).toBeVisible({ timeout: 30_000 });
}

/** The guest link, read from the host's address bar: no clipboard, which Firefox won't let tests read. */
function guestLink(hostUrl: string) {
  const url = new URL(hostUrl);
  const f = new URLSearchParams(url.hash.slice(1));
  return `${url.origin}/${f.get("i")!.replace(/(.{4})(?=.)/g, "$1-")}#k=${f.get("k")}`;
}

/**
 * What was really decoded from each other person: picture frames and sound energy. With a wrong
 * or missing key both stay still, so growth proves decryption, not just arrival.
 */
async function decoded(page: Page) {
  return page.evaluate(async () => {
    type Pub = { track?: { receiver?: RTCRtpReceiver } };
    type Room = { remoteParticipants: Map<string, { trackPublications: Map<string, Pub> }> };
    const room = (window as unknown as { hfRoom: Room }).hfRoom;
    const out: { frames: number; sound: number }[] = [];
    for (const p of room.remoteParticipants.values()) {
      const one = { frames: 0, sound: 0 };
      for (const pub of p.trackPublications.values()) {
        const stats = await pub.track?.receiver?.getStats();
        stats?.forEach((s) => {
          if (s.type !== "inbound-rtp") return;
          if (s.kind === "video") one.frames += s.framesDecoded ?? 0;
          if (s.kind === "audio") one.sound += s.totalAudioEnergy ?? 0;
        });
      }
      out.push(one);
    }
    return out;
  });
}

/** Everyone else's picture and sound keep advancing on this page. */
async function expectLive(page: Page, others: number, who: string) {
  await expect
    .poll(
      async () => {
        const a = await decoded(page);
        await page.waitForTimeout(1500);
        const b = await decoded(page);
        // Layer switches can replace a track's statistics, so compare within one short window only.
        return b.filter((x, i) => a[i] && x.frames > a[i].frames && x.sound > a[i].sound).length;
      },
      { timeout: 45_000, message: `${who} sees and hears ${others} other people` },
    )
    .toBe(others);
}

/**
 * The project's defaults describe desktop Chrome. Another engine must keep its own name: LiveKit
 * chooses how to encrypt from it (see canEncryptFrames).
 */
const ownIdentity = () => ({
  baseURL: test.info().project.use.baseURL,
  ignoreHTTPSErrors: true,
  permissions: [],
  userAgent: undefined,
});
const FAKE_MEDIA = { "media.navigator.streams.fake": true, "media.navigator.permission.disabled": true };

test("Firefox and Chrome share an encrypted call, and stay in it when the key changes", async ({ browser, playwright }) => {
  test.setTimeout(240_000);
  const firefox = await playwright.firefox.launch({ args: [], firefoxUserPrefs: FAKE_MEDIA });
  const opts = { ...ownIdentity(), viewport: { width: 1280, height: 800 } };
  const hostCtx = await firefox.newContext(opts);
  const fxCtx = await firefox.newContext(opts);
  const crCtx = await browser.newContext();
  const [host, fx, cr] = await Promise.all([debugPage(hostCtx), debugPage(fxCtx), debugPage(crCtx)]);

  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Fiona Firefox");
  const link = guestLink(host.url());

  await fx.goto(link);
  await joinAs(fx, "Fritz Firefox");
  await cr.goto(link);
  await joinAs(cr, "Chris Chrome");

  // Every pair: Firefox to Firefox, Firefox to Chrome, Chrome to Firefox.
  await expectLive(host, 2, "Firefox host");
  await expectLive(fx, 2, "Firefox guest");
  await expectLive(cr, 2, "Chrome guest");
  await expect(cr.getByText("Fiona Firefox").first()).toBeVisible(); // names travel encrypted
  await expect(fx.getByText("Chris Chrome").first()).toBeVisible();

  // Camera off and on again from Firefox.
  await host.mouse.move(300, 300);
  await host.getByRole("button", { name: "Turn camera off" }).click();
  await expect(host.getByRole("button", { name: "Turn camera on" })).toBeVisible();
  await host.getByRole("button", { name: "Turn camera on" }).click();
  await expectLive(cr, 2, "Chrome guest, after Firefox's camera came back");

  // The host resets the link: the key changes for everyone while the call runs.
  await host.mouse.move(320, 320);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "Reset invite link" }).click();
  await host.getByRole("button", { name: "Reset link" }).click();
  for (const p of [fx, cr]) await expect.poll(() => new URL(p.url()).hash, { timeout: 15_000 }).toMatch(/\.1$/);
  await expectLive(host, 2, "Firefox host, new key");
  await expectLive(fx, 2, "Firefox guest, new key");
  await expectLive(cr, 2, "Chrome guest, new key");

  await host.mouse.move(300, 300);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  for (const p of [host, fx, cr]) await expect(p.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await firefox.close();
  await crCtx.close();
});

test("a Firefox posing as Chrome is refused, not let in unencrypted", async ({ playwright, browser }) => {
  const firefox = await playwright.firefox.launch({ args: [], firefoxUserPrefs: FAKE_MEDIA });
  const ctx = await firefox.newContext({ ...ownIdentity(), userAgent: test.info().project.use.userAgent });
  const page = await ctx.newPage();
  await page.goto(`/kmtp-wqrs-bhdz#k=${"A".repeat(22)}`);
  await expect(page.getByRole("heading", { name: "This browser can't join encrypted calls" })).toBeVisible();
  await firefox.close();

  // Second line of defence: the browser looks able to encrypt, but attaching it fails in the call.
  // LiveKit alone would carry on in the clear; the app must leave instead.
  const crCtx = await browser.newContext();
  await crCtx.addInitScript(() => {
    (RTCRtpSender.prototype as unknown as { createEncodedStreams: () => never }).createEncodedStreams = () => {
      throw new Error("no encryption here");
    };
  });
  const cr = await crCtx.newPage();
  // How much picture or sound this browser ever sent, read from every connection it opened.
  await cr.addInitScript(() => {
    const w = window as unknown as { pcs: RTCPeerConnection[] };
    w.pcs = [];
    const Real = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Real {
      constructor(c?: RTCConfiguration) {
        super(c);
        w.pcs.push(this);
        setInterval(async () => {
          if (this.connectionState === "closed") return;
          (await this.getStats()).forEach((s) => {
            if (s.type === "outbound-rtp" && s.packetsSent > 0) (window as unknown as { leaked: boolean }).leaked = true;
          });
        }, 50);
      }
    };
  });
  await cr.goto("/");
  await cr.getByRole("button", { name: "Start a call" }).click();
  await cr.getByLabel("Your name").fill("Nora");
  await cr.getByRole("button", { name: "Join now" }).click();
  await expect(cr.getByRole("heading", { name: "This browser can't join encrypted calls" })).toBeVisible({ timeout: 20_000 });
  expect(await cr.evaluate(() => (window as unknown as { pcs: unknown[] }).pcs.length)).toBeGreaterThan(0);
  expect(await cr.evaluate(() => (window as unknown as { leaked?: boolean }).leaked ?? false)).toBe(false);
  await crCtx.close();
});

for (const engine of ["firefox", "webkit"] as const) {
  test(`the pages around a call work in ${engine} on a small phone`, async ({ playwright }) => {
    const b = await playwright[engine].launch({ args: [] });
    const ctx = await b.newContext({ ...ownIdentity(), viewport: { width: 360, height: 740 } });
    const page = await ctx.newPage();
    const errors: string[] = [];
    // Leaving a page cancels its link prefetches, which WebKit reports as page errors.
    page.on("pageerror", (e) => !/[?&]_rsc=/.test(e.message) && errors.push(e.message));

    for (const path of ["/", "/terms", "/privacy", "/contact"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }

    // An encrypted link. A browser that can't encrypt says so plainly instead of failing later.
    await page.goto(`/kmtp-wqrs-bhdz#k=${"A".repeat(22)}`);
    const canEncrypt = await page.evaluate(() => typeof RTCPeerConnection === "function" && typeof RTCRtpScriptTransform === "function");
    await expect(page.getByRole("heading", { name: canEncrypt ? "Ready to join?" : "This browser can't join encrypted calls" })).toBeVisible();
    expect(errors).toEqual([]);
    await b.close();
  });
}
