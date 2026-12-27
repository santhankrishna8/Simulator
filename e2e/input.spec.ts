import { expect, loadExample, test } from "./bench";

/** Click a keypad's edge, which selects it without pressing a key. */
async function selectPad(bench: import("@playwright/test").Page) {
  const pad = (await bench.locator(".canvas").getByRole("button", { name: "Key 1", exact: true }).boundingBox())!;
  await bench.mouse.click(pad.x - pad.width * 0.3, pad.y + pad.height / 2);
}

test("a typed key comes up again, whatever happens to Shift, Ctrl or the selection meanwhile", async ({ bench }) => {
  await loadExample(bench, "Keypad code lock");
  const held = bench.locator('.canvas [role="button"] rect[stroke="#fff"]');
  await selectPad(bench);
  // "*" is Shift and 8, and people let go of Shift first.
  await bench.keyboard.down("Shift");
  await bench.keyboard.down("*");
  await expect(held).toHaveCount(1);
  await bench.keyboard.up("Shift");
  await bench.keyboard.up("8");
  await expect(held).toHaveCount(0);
  await bench.keyboard.down("1");
  await bench.keyboard.down("Control");
  await bench.keyboard.up("1");
  await bench.keyboard.up("Control");
  await expect(held).toHaveCount(0);
  await bench.keyboard.down("1");
  await bench.keyboard.press("Escape");
  await bench.keyboard.up("1");
  await expect(held).toHaveCount(0);
});

test("two tabs on one project follow each other", async ({ bench, context }) => {
  await loadExample(bench, "Blink");
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator(".project-btn")).toContainText("Blink");
  const before = await other.locator("[data-body]").count();
  await bench.locator('.part-card[data-type="motor"]').click();
  await expect(other.locator("[data-body]")).toHaveCount(before + 1);
});

test("Continue goes back to a lesson's first step without starting over", async ({ bench }) => {
  const lessons = bench.getByRole("button", { name: "Lessons", exact: true });
  const card = bench.getByRole("dialog").locator(".lib-card").first();
  await lessons.click();
  await card.getByRole("button", { name: "Start" }).click();
  await bench.locator('.part-card[data-type="motor"]').click();
  const count = await bench.locator("[data-body]").count();
  await lessons.click();
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(bench.getByRole("dialog")).toBeHidden();
  await expect(bench.locator("[data-body]")).toHaveCount(count);
});

test("Escape while renaming a project keeps the old name, and focus stays in the dialog after deleting", async ({ bench }) => {
  await loadExample(bench, "Blink");
  await bench.locator(".project-btn").click();
  const dialog = bench.getByRole("dialog", { name: "Your projects" });
  await dialog.getByRole("button", { name: /^Rename/ }).click();
  await dialog.getByRole("textbox", { name: "Project name" }).fill("Oops");
  await bench.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Oops")).toHaveCount(0);
  await dialog.getByRole("button", { name: /^Duplicate/ }).click();
  await dialog.getByRole("button", { name: /^Delete Blink copy/ }).click();
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await bench.keyboard.press("Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
});

test("pinching with a finger on a hole zooms, and starts no wire", async ({ bench }) => {
  const at = async (n: number) => (await bench.locator('.pin-hit[data-part="bb"]').nth(n).boundingBox())!;
  const mid = (b: { x: number; y: number; width: number; height: number }): [number, number] => [b.x + b.width / 2, b.y + b.height / 2];
  const cdp = await bench.context().newCDPSession(bench);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...points: [number, number][]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const pinch = async (n: number, startsWire: RegExp | null) => {
    const [x, y] = mid(await at(n));
    await touch("touchStart", [x, y]);
    if (startsWire) await expect(bench.locator(".canvas")).toHaveClass(startsWire);
    await touch("touchStart", [x, y], [x + 60, y + 60]);
    await touch("touchMove", [x, y], [x + 90, y + 90]);
    await touch("touchEnd");
  };
  await loadExample(bench, "Light an LED");
  const wires = await bench.locator("[data-wire]").count();
  await pinch(150, /is-wiring/);
  await expect(bench.locator(".canvas")).not.toHaveClass(/is-wiring/);
  // With a wire begun, zooming in to find its other end must not finish it on the way.
  const [x, y] = mid(await at(150));
  await touch("touchStart", [x, y]);
  await touch("touchEnd");
  await expect(bench.locator(".canvas")).toHaveClass(/is-wiring/);
  await pinch(170, null);
  await expect(bench.locator(".canvas")).toHaveClass(/is-wiring/);
  await expect(bench.locator("[data-wire]")).toHaveCount(wires);
});
