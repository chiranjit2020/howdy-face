import { expect, test } from "@playwright/test";

const pages = [
  { path: "/terms", heading: "Terms of Use" },
  { path: "/privacy", heading: "Privacy Policy" },
  { path: "/contact", heading: "Contact" },
];

test("the home page links to Terms, Privacy and Contact", async ({ page }) => {
  await page.goto("/");
  const legal = page.getByRole("navigation", { name: "Legal" });
  for (const p of pages) {
    await legal.getByRole("link", { name: p.heading.split(" ")[0] }).click();
    await expect(page).toHaveURL(p.path);
    await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
    await page.goBack();
  }
});

test("legal pages are complete, readable on a small phone, and name a real contact", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await ctx.newPage();
  for (const p of pages) {
    const res = await page.goto(p.path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
    await expect(page.getByText(/^Version 1\.0 · in effect from 8 December 2026$/)).toBeVisible();
    await expect(page.getByRole("link", { name: "privacy@howdy.chiranjitkarmakar.com" }).first()).toHaveAttribute("href", "mailto:privacy@howdy.chiranjitkarmakar.com");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/\[[^\]]*\]|TODO|lorem|\{\{/i); // no placeholders
    // Nothing wider than the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // The current page is marked in the footer links.
    await expect(page.getByRole("navigation", { name: "Legal" }).locator('[aria-current="page"]')).toHaveAttribute("href", p.path);
  }
  // The Contact page tells reporters to leave the key out of what they send.
  await page.goto("/contact");
  await expect(page.getByRole("heading", { name: "Grievance Officer" })).toBeVisible();
  await expect(page.getByText(/Leave out everything after the "#"/)).toBeVisible();
  await ctx.close();
});

test("the join page says joining means agreeing to the Terms", async ({ page }) => {
  await page.goto("/abcd-efgh-jkmn");
  await expect(page.getByText("By joining, you agree to the")).toBeVisible();
  await expect(page.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
});
