import { expect, run, test } from "./bench";

test("nothing overflows on a phone, and projects open", async ({ bench }) => {
  const wide = () => bench.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await expect(bench.locator(".run-btn")).toBeInViewport({ ratio: 1 });
  await bench.locator(".project-btn").click();
  await expect(bench.getByRole("dialog", { name: "Your projects" })).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
});

test("the top bar's buttons do not overlap on a small phone while running", async ({ bench }) => {
  await bench.setViewportSize({ width: 360, height: 740 });
  await run(bench);
  await expect(bench.getByRole("button", { name: "Reset" })).toBeVisible();
  const boxes = await bench.locator(".topbar button:visible").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i][0]).toBeGreaterThanOrEqual(boxes[i - 1][1] - 0.5);
  expect(boxes.at(-1)![1]).toBeLessThanOrEqual(360);
});
