import type { ConsoleMessage, Locator, Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import { ROUTES } from "./routes.js";
import {
  autoPanel,
  autoPick,
  cardButton,
  expectAutoBuilds,
  expectFitted,
  HANDGUARD,
  MK10,
  openAutoBuild,
  openM4A1With24Parts,
  swapOption,
  swapPanel,
} from "./builder-helpers.js";

/**
 * The site at phone width (the `phone` project in `playwright.config.ts`: 390 × 844, touch,
 * mobile viewport). Every shipped route loads cleanly and fits the screen, and the Builder's
 * phone layout works: one column, where the parts and the panel that swaps one take turns.
 *
 * "Fits" is measured against the 390 px viewport, not `window.innerWidth`. On a mobile
 * viewport Chromium widens the layout viewport to whatever overflows, so `innerWidth` follows
 * the bug instead of exposing it.
 */

const PHONE_WIDTH = 390;

function captureConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

/** How wide the page's content is, in CSS px. More than {@link PHONE_WIDTH} scrolls sideways. */
function contentWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

/**
 * Every element that does not fit the screen (#265), described so a failure names it:
 *
 * - drawn past either edge: its box, cut down by every ancestor that clips sideways, still runs
 *   outside 0–{@link PHONE_WIDTH} px. This catches what the page's scroll width cannot, such as
 *   content hanging off a card that clips it.
 * - silently clipped: it cuts its own content off sideways (`scrollWidth > clientWidth`) without
 *   an ellipsis to say so — the part names and stat values #265 found cut off at a card's edge.
 *
 * A box no wider than 1 px is visually hidden text (`sr-only`), which clips by design. An element
 * built to scroll sideways opts out explicitly with `data-x-scroll`; nothing else is excused.
 */
async function overflowing(page: Page): Promise<string[]> {
  return await page.evaluate((width) => {
    const describe = (el: Element, detail: string) => {
      const name =
        el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().replace(/\s+/g, " ");
      return `<${el.tagName.toLowerCase()}> "${name.slice(0, 60)}" ${detail}`;
    };
    const clipsX = (style: CSSStyleDeclaration) => style.overflowX !== "visible";
    const found: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;

      let left = box.left;
      let right = box.right;
      for (let up = el.parentElement; up !== null && up !== document.body; up = up.parentElement) {
        if (!clipsX(getComputedStyle(up))) continue;
        const clip = up.getBoundingClientRect();
        left = Math.max(left, clip.left);
        right = Math.min(right, clip.right);
      }
      if (right > left && (right > width + 0.5 || left < -0.5)) {
        found.push(describe(el, `is drawn from x=${left.toFixed(1)} to x=${right.toFixed(1)}`));
      }

      if (
        el instanceof HTMLElement &&
        clipsX(style) &&
        el.clientWidth > 1 &&
        el.scrollWidth > el.clientWidth + 1 &&
        style.textOverflow !== "ellipsis" &&
        el.closest("[data-x-scroll]") === null
      ) {
        found.push(
          describe(el, `cuts off its content: ${el.scrollWidth} px in ${el.clientWidth} px`),
        );
      }
    }
    return found;
  }, PHONE_WIDTH);
}

/** Nothing scrolls sideways, and no element hangs off the screen or is cut off unannounced. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await contentWidth(page), `${where} scrolls sideways`).toBeLessThanOrEqual(PHONE_WIDTH);
  expect(await overflowing(page), `${where}: elements that do not fit`).toEqual([]);
}

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (b === null) throw new Error("element has no box");
  return b;
}

test.describe("phone width", () => {
  for (const route of ROUTES) {
    test(`${route.path} loads and fits the screen`, async ({ page }) => {
      const errors = captureConsoleErrors(page);
      await page.goto(route.path, { waitUntil: "networkidle" });
      await expect(page.getByText(route.contains, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });
      await expectFits(page, route.path);
      expect(errors, `Console errors on ${route.path}:\n${errors.join("\n")}`).toEqual([]);
    });
  }

  test("a clashing swap, its undo and its refit work by touch, and everything fits", async ({
    page,
  }) => {
    const errors = captureConsoleErrors(page);
    await openM4A1With24Parts(page);
    // 24 cards, a warning and a price in the hundreds of thousands: all fit.
    await expectFits(page, "the build page");
    const panel = swapPanel(page);
    await expect(panel).toHaveCount(0);

    await cardButton(page, HANDGUARD).tap();
    await expect(panel).toBeFocused();
    await expect(page.getByRole("region", { name: "All parts" })).toHaveCount(0);
    await expectFits(page, "the swap panel");
    // What a thumb presses is 44 px or taller.
    for (const control of await panel.locator("button, input").all()) {
      const { height } = await box(control);
      const which = await control.evaluate((el) => el.outerHTML.slice(0, 80));
      expect(Math.round(height), which).toBeGreaterThanOrEqual(44);
    }

    await swapOption(page, MK10).getByRole("button", { name: /^Fit / }).tap();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toBeInViewport();
    await expectFits(page, "the question");
    await ask.getByRole("button", { name: "Fit it, set 11 aside" }).tap();

    // Back on the parts, at the one that changed.
    await expect(cardButton(page, HANDGUARD)).toBeFocused();
    await expect(cardButton(page, HANDGUARD)).toBeInViewport();
    await expectFitted(page, 14);
    await expectFits(page, "the tray");
    await page.getByRole("button", { name: "Refit LVOA-S" }).tap();
    await expectFitted(page, 24);
    await page.getByRole("button", { name: "Undo" }).tap();
    await expectFitted(page, 14);

    expect(errors, `Console errors on the Builder:\n${errors.join("\n")}`).toEqual([]);
  });

  test("two builds fit side by side, and so does picking one", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.getByRole("button", { name: "Compare", exact: true }).tap();
    const presets = page.getByRole("list", { name: "Presets" });
    await expect(presets).toBeVisible();
    await expectFits(page, "picking a build to compare");
    await presets.getByRole("button", { name: /^SOPMOD II/ }).tap();
    await expect(page.getByRole("region", { name: "Stats" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Parts that differ" })).toBeVisible();
    await expectFits(page, "the comparison");
    for (const control of await page.locator("main button, main a.h-11").all()) {
      expect(Math.round((await box(control)).height)).toBeGreaterThanOrEqual(44);
    }
  });

  test("the switch between the parts and the panel keeps the selected part", async ({ page }) => {
    await openM4A1With24Parts(page);
    await cardButton(page, "mod_magazine").tap();
    const view = page.getByRole("group", { name: "View" });
    await expect(view.getByRole("button", { name: "Swap, buy, quest" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await view.getByRole("button", { name: "All parts" }).tap();
    await expect(cardButton(page, "mod_magazine")).toBeFocused();
    await view.getByRole("button", { name: "Swap, buy, quest" }).tap();
    await expect(page.getByRole("heading", { level: 2, name: "Magazine" })).toBeVisible();
  });

  test("Auto build runs, takes other options in place, and fits", async ({ page }) => {
    const errors = captureConsoleErrors(page);
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    await expectFits(page, "Auto build");

    const options = autoPanel(page, "options");
    await expect(options).toBeHidden();
    await page.getByRole("button", { name: "Change" }).tap();
    await expect(options).toBeVisible();
    await options.getByRole("searchbox").fill("pmag");
    await expect(options.getByRole("button", { name: /^Keep PMAG/ }).first()).toBeVisible();
    await expectFits(page, "Auto build's options");
    // What a thumb presses is 44 px or taller, but for the chart's points: the plot takes those.
    for (const control of await page.locator("main button:visible, main input:visible").all()) {
      const point = await control.evaluate(
        (el) => el.closest('[role=group][aria-label^="Every build found"]') !== null,
      );
      if (point) continue;
      const which = await control.evaluate((el) => el.outerHTML.slice(0, 80));
      expect(Math.round((await box(control)).height), which).toBeGreaterThanOrEqual(44);
    }
    await options.getByRole("switch", { name: "Foregrip" }).tap();
    await page.getByRole("button", { name: "Done" }).tap();
    await expect(options).toBeHidden();
    await expectAutoBuilds(page);

    // The chart, then the picked build, then its parts.
    const tops = [];
    for (const name of ["builds", "result", "parts"] as const) {
      tops.push((await box(autoPanel(page, name))).y);
    }
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    await autoPick(page, "Lowest recoil").tap();
    await expectFits(page, "Auto build with another pick");
    await autoPanel(page, "result").getByRole("button", { name: "Use this build" }).tap();
    await expect(page.getByText(/^Your build is now the one you picked/)).toBeVisible();
    await expectFits(page, "the build it was used on");
    expect(errors, `Console errors on Auto build:\n${errors.join("\n")}`).toEqual([]);
  });

  test("the Buy list ticks and the Quest check reads at phone width", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.getByRole("button", { name: "Swap, buy, quest" }).tap();
    await page.getByRole("tab", { name: "Buy list" }).tap();
    await expectFits(page, "the Buy list");
    const row = page.getByRole("region", { name: "Flea market" }).locator("label").first();
    expect((await box(row)).height).toBeGreaterThanOrEqual(44);
    await row.tap();
    await expect(row.getByRole("checkbox")).toBeChecked();
    await page.getByRole("tab", { name: "Quest" }).tap();
    await expect(page.getByRole("status").getByText("This build passes")).toBeVisible();
    await expectFits(page, "the Quest check");
  });
});
