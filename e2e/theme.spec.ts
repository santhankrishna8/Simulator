import type { Page } from "@playwright/test";
import { expect, loadExample, run, test } from "./bench";

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

/** Text whose contrast with what is painted behind it is below WCAG AA. */
const lowContrast = (page: Page, root = "body") =>
  page.evaluate((sel) => {
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g)!.map(Number);
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 };
    };
    type C = ReturnType<typeof parse>;
    const over = (top: C, under: C): C => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
    const lum = (c: C) => {
      const f = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
      if (el.closest("svg, .sr-only, :disabled") || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join(" ").trim();
      if (!text) continue;
      const layers: C[] = [];
      for (let e: HTMLElement | null = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c.a > 0) layers.push(c);
        if (c.a === 1) break;
      }
      const back = layers.reverse().reduce((under, top) => over(top, under), { r: 255, g: 255, b: 255, a: 1 });
      const style = getComputedStyle(el);
      const a = lum(over(parse(style.color), back)), b = lum(back);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) bad.push(`${ratio.toFixed(2)} "${text.slice(0, 40)}" ${el.className}`);
    }
    return bad;
  }, root);

test("follows the device until told otherwise, and remembers", async ({ bench }) => {
  expect(await theme(bench)).toBe("light");
  await bench.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => theme(bench)).toBe("dark");
  await bench.getByRole("radio", { name: "Light", exact: true }).check();
  expect(await theme(bench)).toBe("light");
  await bench.reload();
  expect(await theme(bench)).toBe("light");
  await expect(bench.getByRole("radio", { name: "Light", exact: true })).toBeChecked();
  await bench.getByRole("radio", { name: "Match device" }).check();
  expect(await theme(bench)).toBe("dark");
  await bench.getByRole("button", { name: "Switch to light colours" }).click();
  expect(await theme(bench)).toBe("light");
});

test("the first paint is already dark", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("simulator.theme.v1", "dark"));
  // Without any of the app's scripts, only the one in the page itself can have set it.
  await page.route("**/_next/static/**/*.js", (r) => r.abort());
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator(".topbar")).toBeVisible();
  expect(await theme(page)).toBe("dark");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(18, 25, 29)");
});

for (const mode of ["light", "dark"] as const) {
  test(`text is readable everywhere in ${mode}`, async ({ bench }) => {
    test.setTimeout(120_000);
    await bench.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await expect.poll(() => theme(bench)).toBe(mode);
    // Polled, because colours fade when they change.
    const check = (where: string) => expect.soft.poll(() => lowContrast(bench), { message: where, timeout: 3000 }).toEqual([]);
    await check("bench");
    await loadExample(bench, "Blink");
    await expect(bench.locator(".cm-content")).toBeVisible();
    await check("editor");
    await run(bench);
    await expect(bench.locator(".run-btn")).toHaveText("Pause");
    await bench.locator('[data-body^="led"], [data-body*="led"]').first().click();
    await check("inspector");
    await bench.getByRole("tab", { name: "Serial monitor" }).click();
    await check("serial");
    await bench.getByRole("tab", { name: "Plotter" }).click();
    await check("plotter");
    await bench.getByRole("button", { name: "Tutor", exact: true }).click();
    await expect(bench.locator(".tutor")).toBeVisible();
    await check("tutor");
    await bench.getByRole("button", { name: "Close tutor" }).click();
    await bench.getByRole("button", { name: "Lessons", exact: true }).click();
    await check("lessons");
    await bench.locator(".lib-card").first().getByRole("button").click();
    await bench.getByRole("button", { name: "Hint" }).click();
    await bench.getByRole("button", { name: "Show me" }).click();
    await check("lesson with a hint");
    await bench.getByRole("button", { name: "Replace my bench?" }).click();
    await expect(bench.locator(".lesson-win")).toBeVisible();
    await check("lesson step done");
    await bench.getByRole("button", { name: "Lessons", exact: true }).click();
    await bench.getByRole("tab", { name: /^Challenges/ }).click();
    await check("challenges");
    await bench.getByRole("button", { name: "Start: Just bright enough" }).click();
    await bench.getByRole("button", { name: "Hint" }).click();
    await check("challenge with a hint");
    await bench.getByRole("button", { name: "Show an answer" }).click();
    await bench.getByRole("button", { name: "Replace my bench?" }).click();
    await run(bench);
    await expect(bench.locator(".lesson-win")).toBeVisible();
    await check("challenge solved");
    await bench.getByRole("button", { name: "Share this circuit" }).click();
    await check("share");
    await bench.getByRole("button", { name: /build guide/i }).click();
    await expect(bench.locator(".modal.guide")).toBeVisible();
    await check("guide");
    await bench.emulateMedia({ media: "print", colorScheme: mode });
    await expect(bench.locator(".guide-body h3").first()).toHaveCSS("color", "rgb(10, 92, 102)");
    await expect(bench.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await bench.emulateMedia({ media: "screen", colorScheme: mode });
    await bench.goto("/start");
    await check("start");
    await bench.goto("/no-such-page");
    await check("not found");
  });
}
