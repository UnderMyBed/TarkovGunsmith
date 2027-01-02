import { hideoutRow, hideoutView, openHideout } from "./hideout-helpers.js";
import { isCut, overlaps, UPGRADES } from "./overlaps.js";
import { openQuests, questRow } from "./quest-helpers.js";
import { test, expect } from "./upstream.js";

/** The Hideout and Quests in a browser whose own text size is set to twice the usual. */

test.use({
  playerProfile: "fresh",
  // What the setting changes, media queries too. A font size on the page would leave those.
  launchOptions: { args: ["--blink-settings=defaultFontSize=32"] },
});

for (const width of [390, 1440]) {
  test.describe(`with text twice as large, at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("nothing on Hideout covers a name or is cut off", async ({ page }) => {
      await openHideout(page);
      expect(await overlaps(page)).toEqual([]);
      for (const name of UPGRADES) {
        await hideoutRow(page, `upgrade-${name}`).click();
        expect(await overlaps(page), name).toEqual([]);
        for (const more of await page.getByRole("button", { name: /^One more/ }).all()) {
          const { right, edge } = await more.evaluate((el) => ({
            right: el.getBoundingClientRect().right,
            edge: el.closest("li")!.getBoundingClientRect().right,
          }));
          expect(right, name).toBeLessThanOrEqual(edge + 1);
        }
      }
      for (const name of ["Upgrades", "Crafts", "Your levels"]) {
        expect(await isCut(hideoutView(page, name)), name).toBe(false);
      }
      expect(await isCut(page.getByRole("group", { name: "Show" }))).toBe(false);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await hideoutView(page, "Crafts").click();
      expect(await overlaps(page)).toEqual([]);
    });

    test("nothing on Quests covers a name", async ({ page }) => {
      await openQuests(page);
      expect(await overlaps(page)).toEqual([]);
      await questRow(page, "Shooter Born in Heaven").click();
      await expect(page.getByRole("button", { name: "One more" }).first()).toBeVisible();
      expect(await overlaps(page)).toEqual([]);
    });
  });
}
