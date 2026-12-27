import type { Page } from "@playwright/test";
import { expect, loadExample, run, test } from "./bench";

const serial = (page: Page) => page.locator(".serial-log");
const start = async (page: Page, example: string) => {
  await loadExample(page, example);
  await run(page);
  await page.getByRole("tab", { name: "Serial monitor" }).click();
};
const middle = async (page: Page, name: RegExp) => {
  const b = (await page.getByRole("button", { name }).boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2];
};

test("a joystick follows the pointer, springs back, and pushes when held still", async ({ bench }) => {
  await start(bench, "Joystick");
  await expect(serial(bench)).toContainText("x 511  y 511", { timeout: 15_000 });
  const [x, y] = await middle(bench, /^Joystick: drag/);
  await bench.mouse.move(x, y);
  await bench.mouse.down();
  await bench.mouse.move(x + 80, y, { steps: 4 });
  await expect(serial(bench)).toContainText("right");
  await expect(serial(bench)).not.toContainText("pushed");
  await bench.mouse.up();
  await bench.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(serial(bench)).toContainText(/x 511  y 511\s*x 511/);
  await bench.mouse.move(x, y);
  await bench.mouse.down();
  await expect(serial(bench)).toContainText("pushed");
  await bench.mouse.up();
});

test("a rotary encoder turns by its arrows, by keyboard and from the inspector", async ({ bench }) => {
  await start(bench, "Rotary encoder");
  await expect(serial(bench)).toContainText("Clicks: 0", { timeout: 15_000 });
  await bench.getByRole("button", { name: "Turn one click right" }).click();
  await expect(serial(bench)).toContainText("Clicks: 1");
  const body = (await bench.locator('[data-body="knob"]').boundingBox())!;
  await bench.mouse.click(body.x + body.width / 2, body.y + 4);
  await bench.locator(".canvas").focus();
  await bench.keyboard.press("d");
  await expect(serial(bench)).toContainText("Clicks: 2");
  for (let i = 0; i < 3; i++) await bench.getByRole("button", { name: "Turn left" }).click();
  await expect(serial(bench)).toContainText("Clicks: -1");
  await bench.getByRole("button", { name: "Push the knob" }).focus();
  await bench.keyboard.down("Enter");
  await expect(serial(bench)).toContainText(/Clicks: -1\s*Clicks: 0/);
  await bench.keyboard.up("Enter");
});
