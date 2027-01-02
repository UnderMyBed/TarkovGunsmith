import type { Locator, Page } from "@playwright/test";
import { DESIGN_LOG } from "../src/features/hideout/testing.js";
import {
  aimFor,
  hideoutList,
  hideoutMessage,
  hideoutRow,
  hideoutView,
  openHideout,
  tile,
} from "./hideout-helpers.js";
import { test, expect } from "./upstream.js";

/**
 * On a narrow page the Hideout's details open under what was pressed: what is pressed in them
 * stays where it is, and focus stays in sight.
 */

test.use({ playerProfile: "fresh" });

const yOf = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().top);
const level = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Every place on the screen a level button has in the frames from now on. */
async function watch(page: Page, name: string): Promise<() => Promise<number[]>> {
  await page.evaluate((label) => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const button = document.querySelector(`[aria-label="${label}"]`);
      seen.push(button === null ? -1 : Math.round(button.getBoundingClientRect().top));
      requestAnimationFrame(look);
    };
    look();
  }, name);
  return () => page.evaluate(() => [...new Set((window as unknown as { seen: number[] }).seen)]);
}

async function pickInPlace(page: Page, name: string) {
  const button = level(page, name);
  await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const before = Math.round(await yOf(button));
  const places = await watch(page, name);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(hideoutMessage(page)).toBeVisible();
  await expect(button).toBeFocused();
  // Two frames more, so that one drawn elsewhere is among those seen.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect(
    (await places()).filter((y) => Math.abs(y - before) > 1),
    `${name}, from ${before}`,
  ).toEqual([]);
}

/** Closes the open row by its own button: it has focus where it goes, or the row in its place. */
async function closeOpenRow(page: Page) {
  const open = page.locator("[data-list-row] button[id^=hideout-upgrade-][aria-expanded=true]");
  const id = (await open.getAttribute("id"))!;
  await open.focus();
  const places = () =>
    page.locator("[data-list-row] > div > button").evaluateAll((all) => all.map(({ id }) => id));
  const at = (await places()).indexOf(id);
  await page.keyboard.press("Enter");
  await expect(open).toHaveCount(0);
  const focused = page.locator(":focus");
  await expect(focused).toHaveAttribute("id", /^hideout-upgrade-/);
  await expect(focused).toBeInViewport({ ratio: 1 });
  const now = await focused.getAttribute("id");
  if (now !== id) {
    await expect(page.locator(`[id="${id}"]`)).not.toBeInViewport({ ratio: 1 });
    expect(now).toBe((await places())[at]);
  }
}

for (const width of [390, 768, 1440]) {
  for (const [row, name] of [
    ["vents-3", "Vents level 0"],
    ["vents-3", "Vents level 3"],
    ["generator-3", "Generator level 0"],
    ["generator-3", "Generator level 3"],
  ] as const) {
    test(`Undo of ${name} keeps the open row in its place, at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openHideout(page);
      const button = hideoutRow(page, `upgrade-${row}`);
      await button.click();
      // Where there is room to keep it there, whatever comes above it.
      await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 300));
      await level(page, name).click();
      await expect(level(page, name)).toHaveAttribute("aria-pressed", "true");
      const open = page.locator(
        "[data-list-row] > div > button:is([aria-expanded=true], [aria-pressed=true])",
      );
      const before = await yOf(open);
      await hideoutMessage(page).getByRole("button", { name: "Undo" }).click();
      await expect(button).toBeFocused();
      // Beside the details a row goes to where it belongs, which can be out of sight.
      if (before < 0 || before > 750) return expect(button).toBeInViewport({ ratio: 1 });
      expect(Math.abs((await yOf(button)) - before)).toBeLessThanOrEqual(1);
    });
  }
}

for (const width of [390, 768]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 844 } });

    for (const [row, name, what] of [
      ["vents-3", "Vents level 3", "raised"],
      ["vents-3", "Vents level 0", "lowered with what needs it"],
      ["generator-3", "Generator level 3", "raised with others"],
      ["booze-generator-1", "Booze Generator level 1", "the last locked one"],
    ] as const) {
      test(`a level picked in the details stays where it is: ${name}, ${what}`, async ({
        page,
      }) => {
        await openHideout(page);
        await hideoutRow(page, `upgrade-${row}`).click();
        await pickInPlace(page, name);
      });
    }

    test("so it does again, with every upgrade listed, and on the way to a goal", async ({
      page,
    }) => {
      await openHideout(page);
      await page.getByRole("button", { name: /^Everything left/ }).click();
      await hideoutRow(page, "upgrade-vents-3").click();
      await pickInPlace(page, "Vents level 1");
      await pickInPlace(page, "Vents level 3");
      await aimFor(page).selectOption("bitcoin-farm 3");
      await hideoutRow(page, "upgrade-generator-3").click();
      await pickInPlace(page, "Generator level 3");
      // A station that isn't on the way is above the list, and stays there.
      await aimFor(page).selectOption("library 1");
      await hideoutRow(page, "upgrade-library-1").click();
      await pickInPlace(page, "Library level 1");
    });

    for (const [row, name] of [
      ["vents-3", "Vents level 3"],
      ["stash-3", "Stash level 3"],
      ["rest-space-3", "Rest Space level 1"],
    ] as const) {
      test(`closing ${row} after ${name} keeps focus where the player is`, async ({ page }) => {
        await openHideout(page);
        const button = hideoutRow(page, `upgrade-${row}`);
        await button.press("Enter");
        await level(page, name).press("Enter");
        await expect(level(page, name)).toHaveAttribute("aria-pressed", "true");
        await closeOpenRow(page);
      });
    }

    test("closing a row after ticking all its items keeps focus where the player is", async ({
      page,
    }) => {
      await openHideout(page);
      const button = hideoutRow(page, "upgrade-lavatory-3");
      await button.press("Enter");
      for (const box of await page.getByRole("checkbox").all()) {
        if (!(await box.isChecked())) await box.press("Space");
      }
      await expect(button).toContainText("Ready");
      await closeOpenRow(page);
    });

    test("closing an item after ticking it goes to the one that took its place", async ({
      page,
    }) => {
      await openHideout(page);
      const wires = tile(page, "Buy or find", "Bundle of wires");
      await wires.press("Enter");
      await page.getByRole("checkbox", { name: /Bundle of wires/ }).press("Space");
      await wires.press("Enter");
      await expect(wires).toHaveCount(0);
      const focused = page.locator(":focus");
      await expect(focused).toHaveAttribute("id", /^hideout-tile-/);
      await expect(focused).toBeInViewport({ ratio: 1 });
    });

    for (const row of ["vents-3", "booze-generator-1", "workbench-3"]) {
      test(`marking ${row} built brings the row that takes its place into view`, async ({
        page,
      }) => {
        await openHideout(page);
        const button = hideoutRow(page, `upgrade-${row}`);
        await button.click();
        const build = page.getByRole("button", { name: /^Mark level/ });
        await build.evaluate((el) => el.scrollIntoView({ block: "start" }));
        const at = await button.evaluate((el) =>
          [...document.querySelectorAll("[data-list-row]")].indexOf(el.closest("li")!),
        );
        await build.click();
        await expect(hideoutMessage(page)).toBeFocused();
        const after = page.locator("[data-list-row] > div > button");
        // The last one, where the one built was the last.
        const place = after.nth(Math.min(at, (await after.count()) - 1));
        await expect(place).toBeInViewport({ ratio: 1 });
        await hideoutMessage(page).getByRole("button", { name: "Close" }).click();
        await expect(place).toBeFocused();
        await expect(place).toBeInViewport({ ratio: 1 });
      });
    }

    test("closing the message of a finished goal leaves focus in sight", async ({ page }) => {
      await openHideout(page);
      await aimFor(page).selectOption("rest-space 3");
      await hideoutRow(page, "upgrade-rest-space-3").click();
      await page.getByRole("button", { name: "Mark level 3 built" }).click();
      await expect(hideoutMessage(page)).toBeFocused();
      await hideoutMessage(page).getByRole("button", { name: "Close" }).click();
      const focused = page.locator(":focus");
      await expect(focused).toHaveAttribute("id", /^hideout-upgrade-/);
      await expect(focused).toBeInViewport({ ratio: 1 });
    });
  });
}

test("closing the message on a wide page leaves focus on the row that took the place", async ({
  page,
}) => {
  await openHideout(page);
  await hideoutRow(page, "upgrade-vents-3").click();
  const at = await yOf(hideoutRow(page, "upgrade-vents-3"));
  await page.getByRole("button", { name: "Mark level 3 built" }).click();
  await expect(hideoutMessage(page)).toBeFocused();
  await hideoutMessage(page).getByRole("button", { name: "Close" }).click();
  const focused = page.locator(":focus");
  await expect(focused).toHaveAttribute("id", /^hideout-upgrade-/);
  await expect(focused).toBeInViewport({ ratio: 1 });
  expect(Math.abs((await yOf(focused)) - at)).toBeLessThan(120);
});

test.describe("with the keyboard, at phone width", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** How much of what has focus the message covers. */
  const covered = (page: Page) =>
    page.evaluate(() => {
      const message = document.querySelector("[aria-label='What changed']")!;
      const focused = document.activeElement!;
      if (message.contains(focused)) return 0;
      const { top, bottom } = focused.getBoundingClientRect();
      const box = message.getBoundingClientRect();
      return top < box.bottom ? Math.max(0, Math.round(bottom - box.top)) : 0;
    });

  test("the message never covers what has focus in the list", async ({ page }) => {
    await openHideout(page);
    await hideoutRow(page, "upgrade-booze-generator-1").click();
    await page.getByRole("button", { name: "Mark level 1 built" }).press("Enter");
    await hideoutList(page).getByRole("button").first().focus();
    for (let i = 0; i < 24; i++) {
      await page.keyboard.press("Tab");
      expect(await covered(page), `after ${i + 1} tabs`).toBe(0);
    }
  });

  test("nor on Your levels, where it was pressed or after", async ({ page }) => {
    await openHideout(page, { log: { ...DESIGN_LOG, levels: {} } });
    await hideoutView(page, "Your levels").click();
    const picked = level(page, "Bitcoin Farm level 3");
    await picked.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await picked.press("Enter");
    await expect(hideoutMessage(page)).toBeVisible();
    await expect.poll(() => covered(page)).toBe(0);
    for (let i = 0; i < 24; i++) {
      await page.keyboard.press("Tab");
      expect(await covered(page), `after ${i + 1} tabs`).toBe(0);
    }
  });
});
