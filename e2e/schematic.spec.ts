import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, loadExample, run, test } from "./bench";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Schematic" });
const open = (page: Page) => page.locator(".schematic-btn").click();

test("draws the circuit, and picking a part selects it on the bench", async ({ bench }) => {
  await loadExample(bench, "Transistor switch");
  await open(bench);
  await expect(dialog(bench).locator("[data-symbol]")).toHaveCount(6);
  await dialog(bench).getByRole("button", { name: "Q1 2N2222A" }).click();
  await expect(dialog(bench).getByRole("button", { name: "Q1 2N2222A" })).toHaveAttribute("aria-pressed", "true");
  await bench.keyboard.press("Escape");
  await expect(dialog(bench)).toBeHidden();
  await expect(bench.locator(".inspector")).toContainText("NPN transistor");
});

test("a wire shows what it joins, and its voltage while running", async ({ bench }) => {
  await loadExample(bench, "Voltage divider");
  await run(bench);
  await open(bench);
  await dialog(bench).locator('[data-net="+9 V"]').focus();
  await bench.keyboard.press("Enter");
  const readout = dialog(bench).locator(".schematic-foot p");
  await expect(readout).toContainText("RV1 10 kΩ");
  await expect(readout).toContainText(/is at (9|8\.99\d?) V/);
  await expect(dialog(bench).locator(".schematic-volts").first()).toContainText("V");
});

test("zooms, moves and goes back to the whole drawing", async ({ bench }) => {
  await loadExample(bench, "Blink");
  await open(bench);
  const svg = dialog(bench).locator(".schematic-stage > svg");
  const view = () => svg.getAttribute("viewBox");
  const whole = await view();
  await dialog(bench).getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(view).not.toBe(whole);
  const near = await view();
  const box = (await svg.boundingBox())!;
  // Dragging from a part moves the drawing and does not pick the part.
  const part = (await dialog(bench).getByRole("button", { name: "Arduino Uno" }).boundingBox())!;
  await bench.mouse.move(part.x + part.width / 2, part.y + part.height / 2);
  await bench.mouse.down();
  await bench.mouse.move(box.x + box.width / 2, box.y + 60, { steps: 5 });
  await bench.mouse.up();
  await expect.poll(view).not.toBe(near);
  await expect(dialog(bench).getByRole("button", { name: "Arduino Uno" })).toHaveAttribute("aria-pressed", "false");
  await dialog(bench).getByRole("button", { name: "Fit" }).click();
  await expect.poll(view).toBe(whole);
});

test("pictures of the schematic and the bench can be saved", async ({ bench }) => {
  const grab = async (press: () => Promise<void>) => {
    const [file] = await Promise.all([bench.waitForEvent("download"), press()]);
    return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
  };
  await loadExample(bench, "Night light");
  await open(bench);
  const svg = await grab(() => dialog(bench).getByRole("button", { name: "Save as SVG" }).click());
  expect(svg.name).toBe("night-light-schematic.svg");
  expect(svg.data.toString()).toContain("LDR1");
  const png = await grab(() => dialog(bench).getByRole("button", { name: "Save as PNG" }).click());
  expect(png.data.subarray(1, 4).toString()).toBe("PNG");
  await dialog(bench).getByRole("button", { name: "Close" }).click();
  await bench.getByRole("button", { name: "Share this circuit" }).click();
  const share = bench.getByRole("dialog", { name: "Share this circuit" });
  const picture = await grab(() => share.getByRole("button", { name: "Bench as SVG" }).click());
  expect(picture.data.toString()).not.toContain("var(--");
  expect(picture.data.toString()).toContain('id="g-metal"');
  expect((await grab(() => share.getByRole("button", { name: "Bench as PNG" }).click())).data.length).toBeGreaterThan(20_000);
});

test("on a small phone it opens from Share and fits", async ({ bench }) => {
  await bench.setViewportSize({ width: 360, height: 740 });
  await expect(bench.locator(".schematic-btn")).toBeHidden();
  await bench.getByRole("button", { name: "Share this circuit" }).click();
  await bench.getByRole("button", { name: "Open the schematic" }).click();
  await expect(dialog(bench)).toBeVisible();
  for (const name of ["Close", "Save as PNG", "Save as SVG", "Zoom in"]) await expect(dialog(bench).getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  expect(await bench.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("the build guide includes the schematic", async ({ bench }) => {
  await loadExample(bench, "Blink");
  await bench.getByRole("button", { name: "Share this circuit" }).click();
  await bench.getByRole("button", { name: "Open the build guide" }).click();
  await expect(bench.getByRole("img", { name: "Schematic of the circuit" })).toContainText("LED1");
});
