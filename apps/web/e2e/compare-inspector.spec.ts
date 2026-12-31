import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import { card, fitButton, pickWeapon, selectSlot, slotRow } from "./builder-helpers.js";

/**
 * Compare's slot inspectors (#279): each side keeps a slot tree with its diff markers, and beside
 * it the parts that fit the selected slot.
 */

test.use({ playerProfile: "fresh" });

const MIAD = "AR-15 Magpul MIAD pistol grip (FDE)";
const A2_GRIP = "AR-15 Colt A2 pistol grip";
/** Compare side `label`'s card: the one holding its weapon picker. */
function side(page: Page, label: "A" | "B"): Locator {
  return page.locator("div.relative.z-10", { has: page.locator(`#compare-weapon-${label}`) });
}

test.describe("Compare with the slot inspector", () => {
  test("each side keeps its tree, inspector and diff markers, and neither scrolls sideways", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/builder", { waitUntil: "networkidle" });
    await pickWeapon(page);
    await expect(card(page, "mod_pistol_grip")).toBeVisible();
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Compare this build" })
      .getByRole("button", { name: "Compare", exact: true })
      .click();
    await expect(page).toHaveURL(/\/builder\/compare$/);

    await expect(page.getByRole("tree")).toHaveCount(2, { timeout: 15_000 });
    await expect(page.getByRole("tree", { name: "Build A slots" })).toBeVisible();
    await expect(page.getByRole("tree", { name: "Build B slots" })).toBeVisible();
    // The same build on both sides: nothing differs yet.
    await expect(page.locator('[data-diff="differs"]')).toHaveCount(0);

    // Swap side B's grip in its own inspector: that slot now differs, on both sides.
    const b = side(page, "B");
    await selectSlot(b, "mod_pistol_grip");
    await fitButton(b, MIAD).click();
    await expect(fitButton(b, MIAD)).toHaveText("Fitted");
    await expect(slotRow(side(page, "A"), "mod_pistol_grip")).toHaveAttribute(
      "data-diff",
      "differs",
    );
    await expect(slotRow(b, "mod_pistol_grip")).toHaveAttribute("data-diff", "differs");
    await expect(fitButton(side(page, "A"), A2_GRIP)).toHaveText("Fitted");

    for (const label of ["A", "B"] as const) {
      const overflow = await side(page, label).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow, `Compare side ${label} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1440,
    );
  });
});
