import type { Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import {
  cardButton,
  expectFitted,
  openM4A1With24Parts,
  openSlot,
  stat,
  swapPanel,
} from "./builder-helpers.js";

/** The Buy list and the Quest check, on the 24-part M4A1 of a player at LL2. */

const buyList = (page: Page) => page.getByRole("region", { name: "Buy list", exact: true });
const headline = (page: Page) => buyList(page).getByRole("status");
const quest = (page: Page) => page.getByRole("region", { name: "Quest", exact: true });
const roubles = async (page: Page) =>
  Number(/₽([\d,]+)/.exec((await headline(page).textContent()) ?? "")![1]!.replaceAll(",", ""));

test.describe("the Buy list", () => {
  test("adds up to the build's price, and ticks survive a reload", async ({ page }) => {
    await openM4A1With24Parts(page);
    const price = (await stat(page, "Price").locator("dd").first().textContent())!;
    await page.getByRole("tab", { name: "Buy list" }).click();
    await expect(headline(page)).toHaveText(`${price}, plus one part you can’t get yet`);
    const before = await roubles(page);

    const boxes = buyList(page).getByRole("region", { name: "Flea market" }).getByRole("checkbox");
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    const left = await roubles(page);
    expect(left).toBeLessThan(before);
    await expect(headline(page)).toContainText("left to spend");
    // The page's price is for the whole build, bought or not.
    await expect(stat(page, "Price").locator("dd").first()).toHaveText(price);

    await page.reload({ waitUntil: "networkidle" });
    await expectFitted(page, 24);
    await page.getByRole("tab", { name: "Buy list" }).click();
    await expect(boxes.nth(0)).toBeChecked();
    await expect(boxes.nth(1)).toBeChecked();
    await expect(boxes.nth(2)).not.toBeChecked();
    expect(await roubles(page)).toBe(left);
  });

  test("works by keyboard alone", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.getByRole("tab", { name: "Swap part" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Buy list" })).toBeFocused();
    const first = buyList(page).getByRole("checkbox").first();
    for (let i = 0; i < 4 && !(await first.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(first).toBeFocused();
    await page.keyboard.press("Space");
    await expect(first).toBeChecked();
    // Back to the part it was opened from.
    await page.keyboard.press("Escape");
    await expect(page.locator('[id$="mod_reciever/mod_barrel"], :focus').first()).toBeVisible();
    await expect(page.getByRole("tab", { name: "Buy list" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});

test.describe("the Quest check", () => {
  test("fails a build that is too heavy, and passes it once it is light enough", async ({
    page,
  }) => {
    await openM4A1With24Parts(page);
    const tab = page.getByRole("tab", { name: "Quest" });
    await tab.click();
    await expect(quest(page).getByRole("heading", { name: "Gunsmith - M4A1" })).toBeVisible();
    await expect(quest(page).getByRole("status")).toHaveText("This build passes 5 of 6.");
    const weight = quest(page).getByRole("listitem").filter({ hasText: "Weight" });
    await expect(weight.getByRole("img", { name: "Fails" })).toBeVisible();

    for (const path of [
      "mod_reciever/mod_handguard",
      "mod_reciever/mod_scope/mod_scope",
      "mod_reciever/mod_sight_rear",
      "mod_pistol_grip",
    ]) {
      await openSlot(page, path);
      await swapPanel(page)
        .getByRole("button", { name: /^Take (it )?off/ })
        .click();
      await expect(cardButton(page, path)).toHaveAccessibleName(/^Add /);
    }
    await tab.click();
    await expect(quest(page).getByRole("status")).toHaveText("This build passes all 6.");
    await expect(weight.getByRole("img", { name: "Passes" })).toBeVisible();
  });

  test("finds a build that passes, and opens it beside the player's own", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.getByRole("tab", { name: "Quest" }).click();
    await expect(
      quest(page).getByRole("heading", { name: /^A build that passes, for ₽[\d,]+$/ }),
    ).toBeVisible({ timeout: 20_000 });
    await quest(page).getByRole("button", { name: "Open it as a new build" }).press("Enter");
    await expect(page).not.toHaveURL(/\/builds\/night$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gunsmith - M4A1");
    await page.getByRole("tab", { name: "Quest" }).click();
    await expect(quest(page).getByRole("status")).toHaveText("This build passes all 6.");
    await expect(quest(page).getByText("A build that passes")).toHaveCount(0);

    await page.goto("/builds/night", { waitUntil: "networkidle" });
    await expectFitted(page, 24);
  });
});
