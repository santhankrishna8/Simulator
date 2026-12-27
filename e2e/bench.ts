import { test as base, expect, type Page } from "@playwright/test";

/** Opens the bench as a returning visitor, without the greeting, and fails on any page error. */
export const test = base.extend<{ bench: Page }>({
  bench: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem("simulator.welcomed.v1", "1"));
    await page.goto("/");
    await expect(page.locator("[data-body]").first()).toBeVisible();
    await provide(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

export const loadExample = async (page: Page, name: string) => {
  await page.locator(".canvas").focus();
  await page.keyboard.press("Escape"); // nothing selected: the inspector lists the examples
  await page.locator(".inspector").getByRole("button", { name: new RegExp(`^${name}\\b`) }).first().click(); // "Blink", not "Blinker"
  await expect(page.locator(".project-btn")).toContainText(name);
};
export const run = (page: Page) => page.locator(".run-btn").click();
export const parts = (page: Page) => page.locator("[data-body]");
/** Replace the whole sketch. */
export const typeSketch = async (page: Page, text: string) => {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData("text/plain", t);
    document.querySelector(".cm-content")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
};
