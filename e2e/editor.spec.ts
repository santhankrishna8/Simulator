import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, loadExample, run, test, typeSketch } from "./bench";

const sketch = (page: Page) => page.locator(".cm-content");

test("suggests, explains and tidies while a sketch is written", async ({ bench }) => {
  await loadExample(bench, "Blink");
  await expect(bench.locator(".hint-count")).toHaveText("No hints");
  await typeSketch(bench, "const int led = 13;  // the red one\n\nvoid setup() {\n}\n\nvoid loop() {\ndigitalWrite(led, HIGH);\n}\n");

  // The sketch check notices the missing pinMode, and its line can be reached from the list.
  await expect(bench.locator(".hint-count")).toHaveText("1 hint");
  await bench.locator(".hint-count").click();
  const hints = bench.getByRole("list", { name: "Sketch check" });
  await expect(hints).toContainText("pinMode(led, OUTPUT);");
  await hints.getByRole("button", { name: "Line 7" }).click();
  await expect(sketch(bench)).toBeFocused();

  // Help over a name of the sketch's own.
  const word = await bench.locator(".cm-line").nth(6).evaluate((line) => {
    const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const at = n.textContent!.indexOf("led");
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, at + 3);
      const r = range.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }
    return { x: 0, y: 0 };
  });
  await bench.mouse.move(word.x, word.y, { steps: 3 });
  await expect(bench.locator(".code-help")).toContainText("the red one");
  await bench.mouse.move(5, 5);

  // Take the suggestion, fill in its first field with another, and the hint goes.
  await bench.locator(".cm-line").nth(2).click();
  await bench.keyboard.press("End");
  await bench.keyboard.press("Enter");
  await bench.keyboard.type("pinM", { delay: 40 });
  await expect(bench.locator(".cm-tooltip-autocomplete")).toContainText("pinMode");
  await expect(bench.locator(".cm-completionInfo")).toContainText("Sets what a pin is for");
  await bench.waitForTimeout(150); // suggestions ignore keys pressed the instant they appear
  await bench.keyboard.press("Tab");
  await expect(sketch(bench)).toContainText("pinMode(pin, OUTPUT)");
  await bench.keyboard.type("led", { delay: 40 });
  await bench.keyboard.press("Escape");
  await bench.keyboard.press("End");
  await bench.keyboard.type(";");
  await expect(bench.locator(".hint-count")).toHaveText("No hints");

  await bench.getByRole("button", { name: "Tidy up" }).click();
  await expect(bench.locator(".cm-line").nth(7)).toHaveText("  digitalWrite(led, HIGH);");

  await bench.getByRole("button", { name: "Find" }).click();
  await bench.keyboard.type("led");
  await bench.getByRole("textbox", { name: "Replace" }).fill("lamp");
  await bench.getByRole("button", { name: "replace all" }).click();
  await expect(sketch(bench)).toContainText("pinMode(lamp, OUTPUT);");
});

test("saves the sketch as an .ino file and opens one", async ({ bench }) => {
  await loadExample(bench, "Blink");
  const [saved] = await Promise.all([bench.waitForEvent("download"), bench.getByRole("button", { name: "Download", exact: true }).click()]);
  expect(saved.suggestedFilename()).toBe("Blink.ino");
  expect(readFileSync(await saved.path(), "utf8")).toContain("digitalWrite(ledPin, HIGH);");

  await bench.getByLabel("Open a sketch file").setInputFiles({ name: "mine.ino", mimeType: "text/plain", buffer: Buffer.from("// from a file\r\nvoid setup() {}\r\nvoid loop() {}\r\n") });
  await expect(sketch(bench)).toContainText("from a file");
  await sketch(bench).click();
  await bench.keyboard.press("Control+z");
  await expect(sketch(bench)).toContainText("digitalWrite(ledPin, HIGH);");
});

test("slows time down, and steps a millisecond at a time while paused", async ({ bench }) => {
  const seconds = async () => {
    const [m, s] = /(\d+):([\d.]+)/.exec(await bench.locator(".topbar .clock").innerText())!.slice(1).map(Number);
    return m * 60 + s;
  };
  await loadExample(bench, "Serial plotter");
  const step = bench.getByRole("button", { name: "Step one millisecond" });
  await step.click();
  await step.click();
  await expect.poll(seconds).toBe(0.002);

  await bench.getByLabel("Simulation speed").selectOption({ label: "1/10 speed" });
  await run(bench);
  await expect(step).toBeDisabled();
  await expect(bench.locator(".topbar .clock")).toContainText("1/10 speed");
  const from = await seconds(), began = Date.now();
  await bench.waitForTimeout(1500);
  const passed = (await seconds()) - from, real = (Date.now() - began) / 1000;
  expect(passed).toBeGreaterThan(0.02);
  expect(passed).toBeLessThan(real * 0.13);

  await bench.getByLabel("Simulation speed").selectOption({ label: "Full speed" });
  await bench.getByRole("tab", { name: "Plotter" }).click();
  await expect(bench.locator(".plotter-legend")).toContainText("wave");
  await bench.getByRole("button", { name: "Pause graph" }).click();
  const [csv] = await Promise.all([bench.waitForEvent("download"), bench.getByRole("button", { name: "Save CSV" }).click()]);
  expect(readFileSync(await csv.path(), "utf8")).toMatch(/^time \(s\),knob,wave\r\n\d+\.\d{3},\d+,[\d.]+\r\n/);

  await bench.getByRole("tab", { name: "Serial monitor" }).click();
  await bench.getByLabel("Timestamps").check();
  await expect(bench.locator(".serial-log")).toContainText(/\d\d:\d\d\.\d{3} {2}knob:/);
});
