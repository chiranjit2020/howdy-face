import { expect, test, type Page } from "@playwright/test";

/**
 * Resource measurements for PERFORMANCE.md, not pass/fail checks: run with HF_MEASURE=1.
 * Numbers come from this machine and Chromium's fake camera, so compare runs, not devices.
 */
test.skip(!process.env.HF_MEASURE, "measurement run only (HF_MEASURE=1)");

async function joinAs(page: Page, name: string) {
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.locator('[data-connection="connected"]')).toBeVisible({ timeout: 20_000 });
}

/** JavaScript bytes actually transferred (compressed) while a page loads. */
async function jsBytes(page: Page, url: string) {
  let total = 0;
  const onResponse = async (r: import("@playwright/test").Response) => {
    if (r.request().resourceType() !== "script") return;
    const sizes = await r.request().sizes().catch(() => null);
    total += sizes?.responseBodySize ?? 0;
  };
  page.on("response", onResponse);
  await page.goto(url, { waitUntil: "networkidle" });
  page.off("response", onResponse);
  return total;
}

test("resource use in a two-person call", async ({ browser }) => {
  test.setTimeout(180_000);
  const hostCtx = await browser.newContext({ permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"] });
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  const landingJs = await jsBytes(host, "/");
  await host.getByRole("button", { name: "Start a call" }).click();
  await joinAs(host, "Hana Host");
  await host.getByRole("button", { name: "Invite people" }).click();
  const invite = await host.evaluate(() => navigator.clipboard.readText());
  const callJs = await jsBytes(guest, invite);
  await joinAs(guest, "Gus Guest");
  await guest.waitForTimeout(10_000); // let the video layers ramp up

  const cdp = await hostCtx.newCDPSession(host);
  await cdp.send("Performance.enable");
  const metric = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  };
  const a = await metric();
  const seconds = 30;
  await host.waitForTimeout(seconds * 1000);
  const b = await metric();
  const busy = ((b.TaskDuration! - a.TaskDuration!) / (b.Timestamp! - a.Timestamp!)) * 100;
  const scripting = ((b.ScriptDuration! - a.ScriptDuration!) / (b.Timestamp! - a.Timestamp!)) * 100;

  const kb = (n: number) => `${Math.round(n / 1024)} KB`;
  const lines = [
    `JS transferred, landing: ${kb(landingJs)}`,
    `JS transferred, call page (guest): ${kb(callJs)}`,
    `Host page main thread busy over ${seconds}s: ${busy.toFixed(1)}% (scripting ${scripting.toFixed(1)}%)`,
    `Host JS heap: ${kb(b.JSHeapUsedSize!)} used of ${kb(b.JSHeapTotalSize!)}`,
    `Host DOM nodes: ${b.Nodes}`,
  ];
  console.log(`\n${lines.join("\n")}\n`);

  await host.mouse.move(210, 200);
  await host.getByRole("button", { name: "More" }).click();
  await host.getByRole("menuitem", { name: "End call for everyone" }).click();
  await host.getByRole("button", { name: "End for everyone" }).click();
  await expect(host.getByRole("heading", { name: "This call has ended" })).toBeVisible({ timeout: 15_000 });
  await Promise.all([hostCtx.close(), guestCtx.close()]);
});
