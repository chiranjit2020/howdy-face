import { expect, test, type Page } from "@playwright/test";

async function joinAs(page: Page, name: string) {
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join room" }).click();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible({ timeout: 20_000 });
}

/** Number of <video> elements that are actually decoding frames. */
const liveVideos = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => v.videoWidth > 0 && v.readyState >= 2).length);

test("two participants see each other, then the host ends the room", async ({ browser }) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  await host.goto("/");
  await host.getByRole("button", { name: "Create room" }).click();
  await expect(host).toHaveURL(/\/r\/[A-Za-z0-9_-]{22}#i=/);
  // The host secret must not stay in the address bar.
  expect(host.url()).not.toContain("h=");
  await joinAs(host, "Hana Host");
  const invite = host.url();

  await guest.goto(invite);
  await joinAs(guest, "Gus Guest");

  // Both sides render two live video streams: their own and the other's.
  await expect.poll(() => liveVideos(host), { timeout: 20_000 }).toBe(2);
  await expect.poll(() => liveVideos(guest), { timeout: 20_000 }).toBe(2);
  await expect(host.getByText("2 people")).toBeVisible();
  await expect(guest.getByText("Hana Host")).toBeVisible();

  // Guests get no host controls.
  await expect(guest.getByRole("button", { name: "End", exact: true })).toHaveCount(0);

  // Mute is reflected on the other side.
  await guest.getByRole("button", { name: "Mute microphone" }).click();
  await expect(guest.getByRole("button", { name: "Unmute microphone" })).toBeVisible();

  await host.getByRole("button", { name: "End", exact: true }).click();
  await host.getByRole("button", { name: "End for all" }).click();
  await expect(host.getByRole("heading", { name: "This room has ended" })).toBeVisible({ timeout: 15_000 });
  await expect(guest.getByRole("heading", { name: "This room has ended" })).toBeVisible({ timeout: 15_000 });

  // The old invite no longer works.
  const late = await browser.newContext();
  const latePage = await late.newPage();
  await latePage.goto(invite);
  await latePage.getByLabel("Your name").fill("Late");
  await latePage.getByRole("button", { name: "Join room" }).click();
  await expect(latePage.getByRole("heading", { name: "This room has ended" })).toBeVisible();

  await Promise.all([hostCtx.close(), guestCtx.close(), late.close()]);
});

test("a tampered invite is rejected without revealing whether the room exists", async ({ page }) => {
  await page.goto(`/r/${"A".repeat(22)}#i=${"B".repeat(43)}&m=m`);
  await page.getByLabel("Your name").fill("Mallory");
  await page.getByRole("button", { name: "Join room" }).click();
  await expect(page.getByRole("heading", { name: "Link not valid" })).toBeVisible();
});

test("security headers are present", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["permissions-policy"]).toContain("camera=(self)");
  expect(h["x-powered-by"]).toBeUndefined();
});
