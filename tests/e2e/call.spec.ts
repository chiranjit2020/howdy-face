import { expect, test, type Page } from "@playwright/test";

async function joinAs(page: Page, name: string) {
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.locator('[data-connection="connected"]')).toBeVisible({ timeout: 20_000 });
}

/** Controls fade out when nobody touches the screen; a person's first touch brings them back. */
async function wake(page: Page) {
  await page.mouse.move(200 + Math.random() * 50, 200);
}

/** Number of <video> elements that are actually decoding frames. */
const liveVideos = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => v.videoWidth > 0 && v.readyState >= 2).length);

test("two participants see each other, then the host ends the room", async ({ browser }) => {
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await expect(host).toHaveURL(/\/r\/[A-Za-z0-9_-]{22}#i=/);
  // The host secret must not stay in the address bar.
  expect(host.url()).not.toContain("h=");
  await joinAs(host, "Hana Host");

  // "Invite people" copies the short link with the call's key after the #: face.../kmtp-wqrs-bhdz#k=…
  await host.getByRole("button", { name: "Invite people" }).click();
  await expect(host.getByText("Invite link copied")).toBeVisible();
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  expect(new URL(invite).pathname).toMatch(/^\/[a-z]{4}-[a-z]{4}-[a-z]{4}$/);
  expect(new URL(invite).hash).toMatch(/^#k=[A-Za-z0-9_-]{22}$/);
  expect(invite).toBe(`${new URL(host.url()).origin}${new URL(invite).pathname}${new URL(invite).hash}`);

  await guest.goto(invite);
  await joinAs(guest, "Gus Guest");

  // Both sides render two live video streams: their own and the other's.
  await expect.poll(() => liveVideos(host), { timeout: 20_000 }).toBe(2);
  await expect.poll(() => liveVideos(guest), { timeout: 20_000 }).toBe(2);
  await expect(host.getByLabel("2 people")).toBeVisible();
  await expect(guest.getByText("Hana Host")).toBeVisible();

  // Two people: the other person fills the screen, you sit in a corner window you can swap.
  await expect(host.getByRole("button", { name: "Swap views" })).toBeVisible();
  // The call timer: the same running time on both sides.
  const timeOf = async (p: Page) => (await p.getByLabel(/^Connected, call time /).getAttribute("aria-label"))?.replace("Connected, call time ", "").replace(". Connection details", "");
  await expect.poll(() => timeOf(host), { timeout: 10_000 }).toMatch(/^0:0[1-9]$/);
  const [h, g] = await Promise.all([timeOf(host), timeOf(guest)]);
  const secs = (s?: string) => Number(s?.split(":")[1]);
  expect(Math.abs(secs(h) - secs(g))).toBeLessThanOrEqual(1);

  // Tapping the time opens the connection numbers: real media, measured, route type only.
  await wake(host);
  await host.getByLabel(/^Connected, call time /).click();
  const details = host.getByRole("dialog", { name: "Connection details" });
  await expect(details).toBeVisible();
  await expect(details.locator('[data-stat="Route"]')).toHaveText(/^(Direct|Relayed)/, { timeout: 10_000 });
  await expect(details.locator('[data-stat="Sending"]')).toHaveText(/\d+ (kbps|Mbps)\s*\d+×\d+/, { timeout: 10_000 });
  await expect(details.locator('[data-stat="Receiving"]')).toHaveText(/\d+ (kbps|Mbps)\s*\d+×\d+/, { timeout: 10_000 });
  await expect(details.locator('[data-stat="Round trip"]')).toHaveText(/\d+ ms/);
  await expect(details).not.toContainText(/\d+\.\d+\.\d+\.\d+/); // never an IP address
  await host.keyboard.press("Escape");
  await expect(details).toHaveCount(0);

  // Guests get no host controls.
  await wake(guest);
  await guest.getByRole("button", { name: "More" }).click();
  await expect(guest.getByRole("menuitem", { name: "End call for everyone" })).toHaveCount(0);
  await guest.keyboard.press("Escape");

  // Mute is reflected on the other side.
  await wake(guest);
  await guest.getByRole("button", { name: "Mute microphone" }).click();
  await expect(guest.getByRole("button", { name: "Unmute microphone" })).toBeVisible();

  // Everyone can see who is here; only the host can remove people.
  await wake(guest);
  await guest.getByRole("button", { name: "2 people" }).click();
  const guestList = guest.getByRole("dialog", { name: "People in this call" });
  await expect(guestList.getByText("Hana Host")).toBeVisible();
  await expect(guestList.getByText("Host", { exact: true })).toBeVisible();
  await expect(guestList.getByRole("button", { name: /Remove/ })).toHaveCount(0);
  await guest.keyboard.press("Escape");
  await wake(host);
  await host.getByRole("button", { name: "2 people" }).click();
  const hostList = host.getByRole("dialog", { name: "People in this call" });
  await expect(hostList.getByText("Gus Guest")).toBeVisible();
  await expect(hostList.getByText("muted")).toBeVisible({ timeout: 10_000 });
  await expect(hostList.getByRole("button", { name: /Remove/ })).toHaveCount(1);
  await host.keyboard.press("Escape");

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(host.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await expect(guest.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });

  // The old invite no longer works.
  const late = await browser.newContext();
  const latePage = await late.newPage();
  await latePage.goto(invite);
  await latePage.getByLabel("Your name").fill("Late");
  await latePage.getByRole("button", { name: "Join now" }).click();
  await expect(latePage.getByRole("heading", { name: "This call has ended" })).toBeVisible();

  await Promise.all([hostCtx.close(), guestCtx.close(), late.close()]);
});

test("the host lets a waiting guest in, and resetting the link locks out the old one", async ({ browser }) => {
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  // Alone, "Invite people" is a button on screen.
  const copyInvite = async () => {
    await wake(host);
    await host.getByRole("button", { name: "Invite people" }).click();
    await expect(host.getByText("Invite link copied")).toBeVisible();
    return host.evaluate(() => navigator.clipboard.readText());
  };
  const invite = await copyInvite();

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitemcheckbox", { name: "Ask before people join" }).click();
  await expect(host.getByRole("menuitemcheckbox", { name: "Ask before people join" })).toHaveAttribute("aria-checked", "true");
  await host.keyboard.press("Escape");

  // The guest waits; the host sees their name and declines.
  await guest.goto(invite);
  await guest.getByLabel("Your name").fill("Gus Guest");
  await guest.getByRole("button", { name: "Join now" }).click();
  await expect(guest.getByRole("heading", { name: "Waiting for the host to let you in" })).toBeVisible();
  const card = host.getByLabel("People waiting to join");
  await expect(card.getByText("Gus Guest")).toBeVisible({ timeout: 15_000 });
  await card.getByRole("button", { name: "Decline" }).click();
  await expect(guest.getByRole("heading", { name: "The host didn't let you in" })).toBeVisible({ timeout: 10_000 });

  // Asking again, and this time the host admits them.
  await guest.getByRole("button", { name: "Ask again" }).click();
  await guest.getByRole("button", { name: "Join now" }).click();
  await card.getByRole("button", { name: "Admit" }).click({ timeout: 15_000 });
  await expect(guest.locator('[data-connection="connected"]')).toBeVisible({ timeout: 20_000 });
  await expect(host.getByLabel("2 people")).toBeVisible();
  // Names reach the other side inside the call, not through LiveKit's records.
  await expect(guest.getByText("Hana Host")).toBeVisible({ timeout: 10_000 });
  await expect(host.getByText("Gus Guest")).toBeVisible({ timeout: 10_000 });

  // Removing takes two taps.
  await wake(host);
  await host.getByRole("button", { name: "2 people" }).click();
  await host.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(guest.locator('[data-connection="connected"]')).toBeVisible();
  await host.getByRole("button", { name: "Remove?" }).click();
  await expect(guest.getByRole("heading", { name: "Removed from the call" })).toBeVisible({ timeout: 15_000 });
  await expect(host.getByText("Removed. To keep them out, reset the invite link")).toBeVisible();
  await expect(host.getByRole("button", { name: "Invite people" })).toBeVisible({ timeout: 15_000 });

  // Reset the link: the new one differs, the old one stops working.
  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "Reset invite link" }).click();
  await host.getByRole("button", { name: "Reset link" }).click();
  await expect(host.getByText("New invite link ready")).toBeVisible();
  const fresh = await copyInvite();
  expect(fresh).not.toBe(invite);
  // The call key changed with it (second slot of the key ring).
  expect(new URL(fresh).hash).toMatch(/^#k=[A-Za-z0-9_-]{22}\.1$/);
  expect(new URL(fresh).hash.slice(3, 25)).not.toBe(new URL(invite).hash.slice(3, 25));

  const late = await browser.newContext();
  const latePage = await late.newPage();
  await latePage.goto(invite);
  await latePage.getByLabel("Your name").fill("Late");
  await latePage.getByRole("button", { name: "Join now" }).click();
  await expect(latePage.getByRole("heading", { name: "Link not valid" })).toBeVisible();

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(host.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await Promise.all([hostCtx.close(), guestCtx.close(), late.close()]);
});

test("calls are end-to-end encrypted: the key never reaches a server, and without it there is nothing to see", async ({ browser }) => {
  test.setTimeout(150_000);
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  // Everything the two browsers send to any server: requests and LiveKit's WebSocket frames.
  const sent: string[] = [];
  for (const p of [host, guest]) {
    p.on("request", (r) => sent.push(r.url(), r.postData() ?? ""));
    p.on("websocket", (ws) => ws.on("framesent", (f) => sent.push(typeof f.payload === "string" ? f.payload : f.payload.toString("latin1"))));
  }

  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await host.getByRole("button", { name: "Invite people" }).click();
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  const key = new URL(invite).hash.slice(3);
  expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/);
  await guest.goto(invite);
  await joinAs(guest, "Gus Guest");
  // Both decrypt each other's video and names.
  await expect.poll(() => liveVideos(guest), { timeout: 30_000 }).toBe(2);
  await expect.poll(() => liveVideos(host), { timeout: 30_000 }).toBe(2);
  await expect(guest.getByText("Hana Host")).toBeVisible({ timeout: 10_000 });

  await wake(guest);
  await guest.getByLabel(/connection details/i).click();
  await expect(guest.getByRole("dialog", { name: "Connection details" }).locator('[data-stat="Encryption"]')).toHaveText("End-to-end");
  await guest.keyboard.press("Escape");

  // Someone with the code but a different key: the server lets them in (it can't tell), but
  // they see and hear nothing, and nobody sees them.
  const evilCtx = await browser.newContext();
  const evil = await evilCtx.newPage();
  const wrongKey = (key[0] === "A" ? "B" : "A") + key.slice(1);
  await evil.goto(`${invite.split("#")[0]}#k=${wrongKey}`);
  await joinAs(evil, "Eve");
  await expect(host.getByLabel("3 people")).toBeVisible({ timeout: 15_000 });
  await evil.waitForTimeout(8000);
  expect(await liveVideos(evil)).toBe(1); // only their own camera
  expect(await liveVideos(guest)).toBe(2); // Eve's tile never decodes
  await expect(evil.getByText("Hana Host")).toHaveCount(0); // names are encrypted too
  await evilCtx.close();

  // A typed code has no key: told to open the whole link instead of joining to black tiles.
  const typedCtx = await browser.newContext();
  const typed = await typedCtx.newPage();
  await typed.goto("/");
  await typed.getByRole("button", { name: "Someone sent you a link?" }).click();
  await typed.getByLabel("Paste the link or code you got").fill(new URL(invite).pathname.slice(1));
  await typed.keyboard.press("Enter");
  await typed.getByLabel("Your name").fill("Typed");
  await typed.getByRole("button", { name: "Join now" }).click();
  await expect(typed.getByRole("heading", { name: "Open the whole invite link" })).toBeVisible({ timeout: 15_000 });
  await typedCtx.close();

  // The host resets the link: everyone present moves to the new key and keeps seeing each other.
  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "Reset invite link" }).click();
  await host.getByRole("button", { name: "Reset link" }).click();
  await expect(host.getByText("New invite link ready. The old one no longer works")).toBeVisible();
  await expect.poll(() => new URL(guest.url()).hash, { timeout: 10_000 }).toMatch(/^#k=[A-Za-z0-9_-]{22}\.1$/);
  const newKey = new URL(guest.url()).hash.slice(3, 25);
  expect(newKey).not.toBe(key);
  await guest.waitForTimeout(3000);
  await expect.poll(() => liveVideos(guest), { timeout: 15_000 }).toBe(2);
  await expect.poll(() => liveVideos(host), { timeout: 15_000 }).toBe(2);

  // Neither key ever left the browsers.
  const all = sent.join("\n");
  expect(all).not.toContain(key);
  expect(all).not.toContain(newKey);

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(guest.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await Promise.all([hostCtx.close(), guestCtx.close()]);
});

test("someone whose connection drops as the host ends the call is not left in an empty room", async ({ browser }) => {
  const host = await (await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] })).newPage();
  const guest = await (await browser.newContext()).newPage();
  // Once `deaf`, the guest never hears LiveKit's goodbye: its signalling just breaks, as on a bad
  // network, and the LiveKit client reconnects. LiveKit would recreate the deleted room for it.
  let deaf = false;
  let reconnected = false;
  await guest.routeWebSocket(/\/rtc/, (ws) => {
    const server = ws.connectToServer();
    const first = !deaf;
    if (!first) reconnected = true;
    server.onMessage((m) => {
      if (!first || !deaf) ws.send(m);
    });
    server.onClose(() => void ws.close({ code: 1011 }));
  });

  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await host.getByRole("button", { name: "Invite people" }).click();
  await guest.goto(await host.evaluate(() => navigator.clipboard.readText()));
  await joinAs(guest, "Gus Guest");
  await expect(host.getByLabel("2 people")).toBeVisible({ timeout: 15_000 });

  deaf = true;
  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(host.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await expect(guest.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 45_000 });
  expect(reconnected).toBe(true); // the race really happened
  await Promise.all([host.context().close(), guest.context().close()]);
});

test("at the 4-hour limit the app warns, then leaves when the server says time is up", async ({ page }) => {
  // Shrink the time left to a few seconds, and let the server's answer be the one it gives once
  // the room has expired (tests/rooms.test.ts proves it gives that answer).
  await page.route(/\/api\/rooms\/[^/]+\/join$/, async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { msLeft: number };
    expect(body.msLeft).toBeGreaterThan(3.9 * 3600_000);
    expect(body.msLeft).toBeLessThanOrEqual(4 * 3600_000);
    await route.fulfill({ response: res, json: { ...body, msLeft: 8000 } });
  });
  await page.route(/\/host-check$/, (route) => route.fulfill({ json: { state: "ended" } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Start a call" }).click();
  await joinAs(page, "Hana Host");
  await expect(page.getByText("This call reaches its 4-hour limit in 1 minute")).toBeVisible();
  await expect(page.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 20_000 });
});

test("the camera comes back after the phone stopped it in the background", async ({ browser }) => {
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  // Keep every camera track the page opens, so the test can kill them like a phone does.
  await hostCtx.addInitScript(() => {
    const w = window as unknown as { __tracks: MediaStreamTrack[] };
    w.__tracks = [];
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await gum(c);
      w.__tracks.push(...s.getVideoTracks());
      return s;
    };
  });
  const host = await hostCtx.newPage();
  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await expect.poll(() => liveVideos(host), { timeout: 20_000 }).toBe(1);

  const setVisibility = (state: "hidden" | "visible") =>
    host.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);

  // Off to WhatsApp: the page is hidden and the phone stops the camera.
  await setVisibility("hidden");
  await host.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.forEach((t) => t.stop()));
  const liveCameras = () =>
    host.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.filter((t) => t.readyState === "live").length);
  expect(await liveCameras()).toBe(0);

  // Back in the call: the camera reopens and the self-view plays again, no refresh.
  await setVisibility("visible");
  await expect.poll(liveCameras, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => liveVideos(host), { timeout: 10_000 }).toBe(1);
  await wake(host);
  await expect(host.getByRole("button", { name: "Turn camera off" })).toBeVisible();

  // Camera off releases the device (the light goes out); camera on opens it again.
  await host.getByRole("button", { name: "Turn camera off" }).click();
  await expect.poll(liveCameras, { timeout: 10_000 }).toBe(0);
  await wake(host);
  await host.getByRole("button", { name: "Turn camera on" }).click();
  await expect.poll(liveCameras, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => liveVideos(host), { timeout: 10_000 }).toBe(1);

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(host.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await hostCtx.close();
});

test("a call still works when everything has to go through the TURN relay", async ({ browser }) => {
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  // The guest is on a network that allows no direct media: relay candidates only.
  await guestCtx.addInitScript(() => localStorage.setItem("hf:relay", "1"));
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await host.getByRole("button", { name: "Invite people" }).click();
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  await guest.goto(invite);
  await joinAs(guest, "Gus Guest");

  await expect.poll(() => liveVideos(guest), { timeout: 30_000 }).toBe(2);
  await expect.poll(() => liveVideos(host), { timeout: 30_000 }).toBe(2);
  await wake(guest);
  await guest.getByLabel(/connection details/i).click();
  const details = guest.getByRole("dialog", { name: "Connection details" });
  await expect(details.locator('[data-stat="Route"]')).toHaveText(/^Relayed/, { timeout: 15_000 });
  await expect(details.locator('[data-stat="Receiving"]')).toHaveText(/\d+ (kbps|Mbps)\s*\d+×\d+/, { timeout: 15_000 });
  // Printed for PERFORMANCE.md: the numbers seen through the relay.
  console.log("TURN relay:", (await details.innerText()).replace(/\n/g, " | "));

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(guest.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await Promise.all([hostCtx.close(), guestCtx.close()]);
});

test("on a slow connection the picture drops to the smallest layer, then comes back", async ({ browser }) => {
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  await guestCtx.addInitScript(() => localStorage.setItem("hf:debug", "1"));
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await host.getByRole("button", { name: "Invite people" }).click();
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  await guest.goto(invite);
  await joinAs(guest, "Gus Guest");
  await expect.poll(() => liveVideos(guest), { timeout: 20_000 }).toBe(2);

  // The media server treats the guest's downlink as this many bits per second (0 = real network).
  const limit = (bps: number) =>
    guest.evaluate((b) => (window as unknown as { hfRoom: { simulateScenario: (s: string, a: number) => Promise<void> } }).hfRoom.simulateScenario("subscriber-bandwidth", b), bps);
  await wake(guest);
  await guest.getByLabel(/connection details/i).click();
  const details = guest.getByRole("dialog", { name: "Connection details" });
  const receiving = details.locator('[data-stat="Receiving"]');
  const pixels = async () => {
    const m = (await receiving.innerText()).match(/(\d+)×(\d+)/);
    return m ? Number(m[1]) * Number(m[2]) : 0;
  };
  // Video starts on the smallest layer and climbs as the link proves itself.
  await expect.poll(pixels, { timeout: 30_000 }).toBeGreaterThan(320 * 180);
  const full = await pixels();
  console.log("Slow link, normal:", await receiving.innerText());

  // Barely a signal: the server forwards the smallest, slowest layer instead of letting the
  // picture stall, and the voice keeps going. (Whether video pauses entirely is the server's
  // call; LiveKit Cloud keeps this layer flowing under its simulation.)
  await limit(40_000);
  await expect.poll(pixels, { timeout: 30_000 }).toBe(320 * 180);
  await guest.waitForTimeout(4000);
  console.log("Slow link, 40 kbps:", await receiving.innerText());

  // The connection recovers: the picture climbs back by itself.
  await limit(0);
  await expect.poll(pixels, { timeout: 30_000 }).toBeGreaterThan(320 * 180);
  await guest.waitForTimeout(6000);
  console.log("Slow link, recovered:", await receiving.innerText());
  await expect.poll(() => liveVideos(guest), { timeout: 10_000 }).toBe(2);

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(guest.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await Promise.all([hostCtx.close(), guestCtx.close()]);
});

test("on a network that blocks UDP, the call reconnects over TCP and keeps going", async ({ browser }) => {
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  await guestCtx.addInitScript(() => localStorage.setItem("hf:debug", "1"));
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  await host.goto("/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await host.getByRole("button", { name: "Invite people" }).click();
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  await guest.goto(invite);
  await joinAs(guest, "Gus Guest");
  await expect.poll(() => liveVideos(guest), { timeout: 20_000 }).toBe(2);

  // LiveKit drops the guest's media and has it come back over TCP only, as on a network that
  // blocks UDP. (Cloud ignores the matching TLS scenario, so TURN over TLS stays a manual check.)
  await guest.evaluate(() => (window as unknown as { hfRoom: { simulateScenario: (s: string) => Promise<void> } }).hfRoom.simulateScenario("force-tcp"));
  await wake(guest);
  await guest.getByLabel(/connection details/i).click();
  const details = guest.getByRole("dialog", { name: "Connection details" });
  await expect(details.locator('[data-stat="Route"]')).toHaveText(/\((TCP|TLS)\)$/, { timeout: 30_000 });
  await expect(details.locator('[data-stat="Reconnects"]')).not.toHaveText("0");
  await expect(guest.locator('[data-connection="connected"]')).toBeVisible({ timeout: 20_000 });
  await expect(details.locator('[data-stat="Receiving"]')).toHaveText(/\d+ (kbps|Mbps)\s*\d+×\d+/, { timeout: 20_000 });
  await guest.waitForTimeout(4000);
  console.log("UDP blocked:", (await details.innerText()).replace(/\n/g, " | "));
  await expect.poll(() => liveVideos(guest), { timeout: 10_000 }).toBe(2);

  await wake(host);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(guest.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await Promise.all([hostCtx.close(), guestCtx.close()]);
});

test("a short link unfolds into the HowdyFace card in chat apps", async ({ page, request }) => {
  const html = await (await request.get("/abcd-efgh-jkmn")).text();
  expect(html).toContain('property="og:title" content="Join my video call on HowdyFace"');
  const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  expect(image).toMatch(/^https?:\/\/.+\/og\/howdyface-invite\.png$/);
  const png = await request.get(new URL(image!).pathname);
  expect(png.headers()["content-type"]).toBe("image/png");

  // A code typed without dashes lands on the tidy link; an unknown code is simply "not valid".
  await page.goto("/ABCDEFGHJKMN");
  await expect(page).toHaveURL(/\/abcd-efgh-jkmn$/);
  await page.getByLabel("Your name").fill("Mallory");
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.getByRole("heading", { name: "Link not valid" })).toBeVisible();
});

test("a tampered invite is rejected without revealing whether the room exists", async ({ page }) => {
  await page.goto(`/r/${"A".repeat(22)}#i=${"B".repeat(43)}&m=m`);
  await page.getByLabel("Your name").fill("Mallory");
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.getByRole("heading", { name: "Link not valid" })).toBeVisible();
});

test("HowdyFace can be installed to the home screen, and nothing is cached on the device", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const manifest = (await (await request.get(href!)).json()) as { name: string; display: string; start_url: string; icons: { src: string; sizes: string; purpose?: string }[] };
  expect(manifest).toMatchObject({ name: "HowdyFace", display: "standalone", start_url: "/" });
  expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()["content-type"]).toBe("image/png");
  // No service worker: call links and pages are never stored on the phone.
  expect(await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations())?.length ?? 0)).toBe(0);
});

test("security headers are present", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["permissions-policy"]).toContain("camera=(self)");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("pages only run scripts carrying a fresh per-request nonce", async ({ request, page }) => {
  const nonceOf = (csp?: string) => csp?.match(/'nonce-([^']+)'/)?.[1];
  const a = nonceOf((await request.get("/")).headers()["content-security-policy"]);
  const b = nonceOf((await request.get("/")).headers()["content-security-policy"]);
  expect(a).toBeTruthy();
  expect(a).not.toBe(b);
  const csp = (await request.get("/")).headers()["content-security-policy"] ?? "";
  expect(csp.split("; ").find((d) => d.startsWith("script-src"))).not.toContain("'unsafe-inline'");

  // The app still works under the policy, and an injected inline script is refused.
  const violations: string[] = [];
  page.on("console", (m) => m.text().includes("Content Security Policy") && violations.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start a call" })).toBeEnabled();
  // Markup injection (the usual XSS shape): an inline event handler must not run.
  await page.evaluate(() => {
    const div = document.createElement("div");
    div.innerHTML = `<img src="data:," onerror="window.__injected = true">`;
    document.body.append(div);
  });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected === true)).toBe(false);
  expect(violations.length).toBeGreaterThan(0);
});

test("API responses may not load or run anything", async ({ request }) => {
  const res = await request.post("/api/rooms", { data: {}, headers: { origin: "https://evil.example" } });
  expect(res.status()).toBe(400);
  expect(res.headers()["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
  expect(res.headers()["cache-control"]).toContain("no-store");
});
