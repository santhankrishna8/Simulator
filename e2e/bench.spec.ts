import { expect, loadExample, parts, run, test, typeSketch } from "./bench";

const hasCompiler = () => !!test.info().config.metadata.compiler;
const serial = (page: import("@playwright/test").Page) => page.getByRole("log").or(page.locator(".serial-log")).first();

test("greets a first-time visitor", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "Welcome to the bench" })).toBeVisible();
});

test("runs an Arduino example and shows what it prints", async ({ bench }) => {
  await loadExample(bench, "Temperature and humidity");
  await run(bench);
  await bench.getByRole("tab", { name: "Serial monitor" }).click();
  await expect(serial(bench)).toContainText("Temperature: 22.00 C", { timeout: 15_000 });
});

test("compiles an edited sketch, and says what is wrong with a broken one", async ({ bench }) => {
  test.skip(!hasCompiler(), "needs the Arduino toolchain");
  await loadExample(bench, "Blink");
  await typeSketch(bench, 'void setup() { Serial.begin(9600); Serial.println("hello from a test"); }\nvoid loop() {}\n');
  await bench.getByRole("button", { name: "Upload and run" }).click();
  await bench.getByRole("tab", { name: "Serial monitor" }).click();
  await expect(serial(bench)).toContainText("hello from a test", { timeout: 20_000 });
  await bench.getByRole("tab", { name: "Code" }).click();
  await typeSketch(bench, "void setup() { nonsense(); }\nvoid loop() {}\n");
  await bench.getByRole("button", { name: "Upload and run" }).click();
  await expect(bench.getByLabel("Compiler messages")).toContainText("nonsense", { timeout: 20_000 });
});

test("work survives a reload and stays in Projects when an example is opened", async ({ bench }) => {
  await loadExample(bench, "Blink");
  await typeSketch(bench, "// my own work\nvoid setup() {}\nvoid loop() {}\n");
  await bench.reload();
  await bench.locator(".code-toggle").click();
  await expect(bench.locator(".cm-content")).toContainText("my own work");
  await loadExample(bench, "Fade with PWM");
  await expect(bench.locator(".toast")).toContainText("“Blink” is saved in Projects");
  await expect(bench.locator(".cm-content")).not.toContainText("my own work");
  await bench.locator(".project-btn").click();
  await bench.getByRole("dialog").getByRole("button", { name: /^Blink/ }).click();
  await expect(bench.locator(".cm-content")).toContainText("my own work");
});

test("projects can be renamed, duplicated and deleted", async ({ bench }) => {
  await bench.locator(".project-btn").click();
  const dialog = bench.getByRole("dialog", { name: "Your projects" });
  await dialog.getByRole("button", { name: /^Rename/ }).click();
  await dialog.getByRole("textbox", { name: "Project name" }).fill("Robot");
  await bench.keyboard.press("Enter");
  await dialog.getByRole("button", { name: "Duplicate Robot" }).click();
  await expect(dialog.locator(".project")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Delete Robot copy" }).click();
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await expect(dialog.locator(".project")).toHaveCount(1);
  await bench.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(bench.locator(".project-btn")).toContainText("Robot");
});

test("Delete behind an open dialog leaves the bench alone", async ({ bench }) => {
  await loadExample(bench, "Blink");
  const before = await parts(bench).count();
  await bench.locator(".canvas").focus();
  await bench.keyboard.press("Control+a");
  await bench.getByRole("button", { name: "Share this circuit" }).click();
  await bench.keyboard.press("Backspace");
  await bench.keyboard.press("Escape");
  await expect(parts(bench)).toHaveCount(before);
});

test("selects, copies, pastes, moves and undoes a group", async ({ bench }) => {
  await loadExample(bench, "Blink");
  const before = await parts(bench).count();
  await bench.locator(".canvas").focus();
  await bench.keyboard.press("Control+a");
  await expect(bench.locator(".inspector")).toContainText("parts selected");
  await bench.keyboard.press("Control+c");
  await bench.keyboard.press("Control+v");
  await expect(parts(bench)).toHaveCount(before * 2 - 1); // everything but a second Arduino
  await bench.keyboard.press("ArrowRight");
  await bench.keyboard.press("Delete");
  await expect(parts(bench)).toHaveCount(before);
  for (let i = 0; i < 3; i++) await bench.keyboard.press("Control+z");
  await expect(parts(bench)).toHaveCount(before);
});

test("shift-drag selects the parts it touches", async ({ bench }) => {
  await loadExample(bench, "Blink");
  const box = (await bench.locator(".canvas").boundingBox())!;
  await bench.keyboard.down("Shift");
  await bench.mouse.move(box.x + 4, box.y + 4);
  await bench.mouse.down();
  await bench.mouse.move(box.x + box.width - 4, box.y + box.height - 60, { steps: 5 });
  await bench.mouse.up();
  await bench.keyboard.up("Shift");
  await expect(bench.locator(".inspector")).toContainText("parts selected");
});

test("a wire can be made with the keyboard alone", async ({ bench }) => {
  await loadExample(bench, "Temperature and humidity");
  const wires = bench.locator("[data-wire]");
  const before = await wires.count();
  await bench.locator(".canvas").focus();
  await bench.keyboard.press("n");
  await bench.keyboard.press("Enter");
  await expect(bench.locator(".canvas")).toHaveClass(/is-wiring/);
  for (let i = 0; i < 7; i++) await bench.keyboard.press("n");
  await bench.keyboard.press("Enter");
  await expect(bench.locator(".canvas")).not.toHaveClass(/is-wiring/);
  expect(await wires.count()).toBeGreaterThan(before);
});

test("the keypad works with the mouse and with typed keys", async ({ bench }) => {
  await loadExample(bench, "Keypad code lock");
  await run(bench);
  await bench.getByRole("tab", { name: "Serial monitor" }).click();
  await expect(serial(bench)).toContainText("Enter the code", { timeout: 15_000 });
  await bench.locator(".canvas").getByRole("button", { name: "Key 1", exact: true }).click({ delay: 150 });
  await expect(serial(bench)).toContainText("Key: 1");
  // Select the keypad by its border, then type.
  const pad = (await bench.locator(".canvas").getByRole("button", { name: "Key 1", exact: true }).boundingBox())!;
  await bench.mouse.click(pad.x - pad.width * 0.3, pad.y + pad.height / 2);
  for (const k of ["2", "3", "4", "#"]) {
    await bench.keyboard.press(k, { delay: 150 });
    await bench.waitForTimeout(100);
  }
  await expect(serial(bench)).toContainText("Unlocked");
});

test("the buttons in the top bar never cover each other", async ({ bench }) => {
  await run(bench); // brings out Reset
  await expect(bench.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
  for (let width = 1700; width >= 360; width -= 40) {
    await bench.setViewportSize({ width, height: 800 });
    const clash = await bench.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>(".topbar :is(button, a, .clock)")].filter((e) => e.offsetParent)
        .map((e) => ({ name: e.ariaLabel ?? e.innerText, r: e.getBoundingClientRect() }));
      return all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1).map((b) => `${a.name} and ${b.name}`));
    });
    expect(clash, `${width} px wide`).toEqual([]);
  }
});
