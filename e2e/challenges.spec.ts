import { expect, test } from "./bench";
import type { Page } from "@playwright/test";

const openChallenges = async (page: Page) => {
  await page.getByRole("button", { name: "Lessons", exact: true }).click();
  await page.getByRole("tab", { name: /^Challenges/ }).click();
};
const card = (page: Page) => page.getByRole("region", { name: /^Challenge: / });

test("a challenge has its own bench, hints, an answer and a memory", async ({ bench }) => {
  await openChallenges(bench);
  await expect(bench.locator(".lib-card")).toHaveCount(15);
  await bench.getByRole("button", { name: "Start: Just bright enough" }).click();
  await expect(card(bench)).toContainText("between 5 and 15 mA");
  await expect(bench.locator(".project-btn")).toContainText("Challenge: Just bright enough");

  // Hints come one at a time.
  await card(bench).getByRole("button", { name: "Hint" }).click();
  await expect(card(bench)).toContainText("Hint 1 of 2");
  await expect(card(bench)).not.toContainText("Hint 2 of 2");
  await card(bench).getByRole("button", { name: "Another hint" }).click();
  await expect(card(bench)).toContainText("Hint 2 of 2");

  // Running the empty bench solves nothing.
  await bench.locator(".run-btn").click();
  await expect(bench.locator(".run-btn")).toHaveText("Pause");
  await bench.waitForTimeout(800);
  await expect(card(bench)).not.toContainText("Challenge solved");

  // The answer asks before it replaces the bench.
  const parts = await bench.locator("[data-body]").count();
  await card(bench).getByRole("button", { name: "Show an answer" }).click();
  expect(await bench.locator("[data-body]").count()).toBe(parts);
  await card(bench).getByRole("button", { name: "Replace my bench?" }).click();
  await bench.locator(".run-btn").click(); // a new bench starts paused
  await expect(card(bench)).toContainText("Challenge solved");
  await expect(card(bench)).toContainText(/Your LED runs at [\d.]+ mA/);
  await expect(card(bench).locator(".goals li.is-on")).toHaveCount(3);

  // Solved is remembered, and the bench is there to go back to.
  await card(bench).getByRole("button", { name: /^Next: / }).click();
  await expect(card(bench)).toContainText("Two for the price of one");
  await expect(card(bench)).not.toContainText("Hint 1");
  await bench.waitForTimeout(600); // the save
  await bench.reload();
  await expect(card(bench)).toContainText("Two for the price of one");
  await openChallenges(bench);
  await expect(bench.getByRole("tab", { name: /1 of 15/ })).toBeVisible();
  await expect(bench.locator(".lib-solved")).toHaveCount(1);
  await bench.getByRole("button", { name: "Continue: Just bright enough" }).click();
  await expect(bench.locator(".project-btn")).toHaveText(/Challenge: Just bright enough/);
  expect(await bench.locator("[data-body]").count()).toBeGreaterThan(parts);
  await card(bench).getByRole("button", { name: "Leave the challenge" }).click();
  await expect(card(bench)).toHaveCount(0);
});

test("an answer with a sketch runs without the compiler", async ({ bench }) => {
  await bench.route("**/api/compile", (r) => r.abort());
  await openChallenges(bench);
  await bench.getByRole("button", { name: "Start: Twice a second" }).click();
  await card(bench).getByRole("button", { name: "Show an answer" }).click();
  await card(bench).getByRole("button", { name: "Replace my bench?" }).click();
  await bench.locator(".run-btn").click();
  await expect(card(bench)).toContainText("Challenge solved", { timeout: 30_000 });
});

test("challenges fit a narrow phone", async ({ bench }) => {
  await bench.setViewportSize({ width: 360, height: 700 });
  await openChallenges(bench);
  const dialog = bench.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const sideways = () => dialog.locator(".modal-body").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(await sideways()).toBe(0);
  await bench.getByRole("button", { name: "Start: Just bright enough" }).click();
  await expect(card(bench)).toBeVisible();
  await expect(bench.getByRole("button", { name: "Challenge", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await bench.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const box = (await card(bench).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(361);
});
