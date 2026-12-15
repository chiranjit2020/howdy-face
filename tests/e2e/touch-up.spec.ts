import { expect, test } from "@playwright/test";

// Touch up: background blur and a light grade, applied on the sender's device. Its files
// come from this site only, and the CSP lets the WebAssembly run.
test("touch up turns on from the menu and loads only from this site", async ({ page }) => {
  const offSite: string[] = [];
  const cspErrors: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (/mediapipe|tflite|wasm/.test(url.pathname) && url.origin !== new URL(page.url() || "http://x").origin) offSite.push(r.url());
  });
  page.on("console", (m) => {
    if (/Content Security Policy|isn't available/i.test(m.text())) cspErrors.push(m.text());
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Start a call" }).click();
  await page.getByLabel("Your name").fill("Tia Touch");
  await page.getByRole("button", { name: "Join now" }).click();
  await expect(page.locator('[data-connection="connected"]')).toBeVisible({ timeout: 20_000 });

  const model = page.waitForResponse((r) => r.url().endsWith("/mediapipe/selfie_segmenter.tflite"));
  await page.mouse.move(220, 200);
  await page.getByRole("button", { name: "More" }).click();
  const item = page.getByRole("menuitemcheckbox", { name: "Touch up" });
  await expect(item).toHaveAttribute("aria-checked", "false");
  await item.click();
  await expect(item).toHaveAttribute("aria-checked", "true");
  expect((await model).status()).toBe(200);

  // Processed frames reach the local preview, and it keeps playing.
  await page.waitForTimeout(3000);
  const playing = await page.evaluate(() => [...document.querySelectorAll("video")].some((v) => v.videoWidth > 0 && v.readyState >= 2));
  expect(playing).toBe(true);
  await expect(page.getByText("Touch up isn't available on this device")).toHaveCount(0);
  expect(offSite).toEqual([]);
  expect(cspErrors).toEqual([]);
  await page.screenshot({ path: "test-results/touch-up-on.png" });

  // And off again (a switch leaves the menu open).
  await item.click();
  await expect(item).toHaveAttribute("aria-checked", "false");
});
