import type { Locator } from "@playwright/test";
import { hideoutDetails, hideoutRow, hideoutSearch, openHideout } from "./hideout-helpers.js";
import { isCut, overlaps, UPGRADES } from "./overlaps.js";
import { openQuests } from "./quest-helpers.js";
import { test, expect } from "./upstream.js";

/** The Hideout and Quests on narrow screens, and the pictures on a wide one. */

test.use({ playerProfile: "fresh" });

for (const width of [320, 344, 360, 375, 390]) {
  test(`no name runs under a counter at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openHideout(page);
    for (const name of UPGRADES) {
      await hideoutRow(page, `upgrade-${name}`).click();
      expect(await overlaps(page), name).toEqual([]);
    }
    if (width < 390) return;
    // There is room for the two side by side, and for what a skill asks.
    await hideoutRow(page, "upgrade-vents-3").click();
    const battery = page
      .locator("li")
      .filter({ has: page.getByLabel(/^I have 4 Car battery/) })
      .last();
    const middle = async (locator: Locator) => {
      const { y, height } = (await locator.boundingBox())!;
      return y + height / 2;
    };
    const counter = battery.getByRole("button", { name: /^One more/ });
    expect(
      Math.abs(
        (await middle(battery.locator("label").filter({ hasText: "Car battery" }))) -
          (await middle(counter)),
      ),
    ).toBeLessThan(2);
  });
}

test("a phone's row says which skill an upgrade needs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHideout(page);
  const text = hideoutRow(page, "upgrade-vents-3").getByText(/Check you have Strength 2$/);
  await expect(text).toBeVisible();
  expect(await isCut(text)).toBe(false);
});

for (const path of ["Hideout", "Quests"]) {
  test(`the search box of ${path} fills a row of its own at 320 px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await (path === "Hideout" ? openHideout(page) : openQuests(page));
    const box = (await hideoutSearch(page).boundingBox())!;
    expect([box.x, box.width]).toEqual([16, 288]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
}

test("the pictures beside the list load without a scroll", async ({ page }) => {
  const asked = new Set<string>();
  page.on("request", (request) => asked.add(request.url()));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHideout(page);
  const pictures = hideoutDetails(page).locator("img");
  await expect(pictures).toHaveCount(5);
  for (const picture of await pictures.all()) {
    const src = (await picture.getAttribute("src"))!;
    await expect.poll(() => asked.has(src), src).toBe(true);
  }
});
