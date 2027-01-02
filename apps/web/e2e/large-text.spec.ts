import { aimFor, hideoutRow, hideoutView, openHideout } from "./hideout-helpers.js";
import { mapButton, mapFrame, mapRow, mapTab, mapsCard, openMaps } from "./maps-helpers.js";
import { isCut, overlaps, UPGRADES } from "./overlaps.js";
import { openQuests, questRow } from "./quest-helpers.js";
import { test, expect } from "./upstream.js";

/** The Hideout, Quests and Maps in a browser whose own text size is set to twice the usual. */

test.use({
  playerProfile: "fresh",
  // What the setting changes, media queries too. A font size on the page would leave those.
  launchOptions: { args: ["--blink-settings=defaultFontSize=32"] },
});

test("names in the item panels and the choice of a station are whole on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openHideout(page);
  const names = page.locator("button[id^=hideout-tile-] > span > span:first-child");
  expect(await names.count()).toBeGreaterThan(6);
  for (const name of await names.all()) {
    if (await name.isVisible()) expect(await isCut(name), (await name.textContent())!).toBe(false);
  }
  // The text of a select has no box of its own to ask for.
  expect(
    await aimFor(page).evaluate((el) => {
      const copy = document.createElement("span");
      copy.textContent = "Aim for one station";
      const { font, paddingLeft } = getComputedStyle(el);
      Object.assign(copy.style, { font, position: "absolute", whiteSpace: "normal" });
      copy.style.width = `${el.clientWidth - 2 * parseFloat(paddingLeft) - 20}px`;
      document.body.append(copy);
      const needed = copy.offsetHeight;
      copy.remove();
      return needed - el.clientHeight;
    }),
  ).toBeLessThanOrEqual(0);
});

for (const path of ["/", "/builds", "/ammo", "/quests", "/hideout", "/maps", "/profile"]) {
  test(`the header of ${path} fits a narrow phone`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path, { waitUntil: "networkidle" });
    const links = page.locator("header a");
    for (const link of await links.all()) {
      const { left, right } = await link.evaluate((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return text.getBoundingClientRect();
      });
      expect(left, path).toBeGreaterThanOrEqual(0);
      expect(right, path).toBeLessThanOrEqual(320);
      expect(await isCut(link)).toBe(false);
    }
    expect(await isCut(page.locator("header"))).toBe(false);
  });
}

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

    test("nothing on Maps is cut off, and its buttons can be reached", async ({ page }) => {
      await openMaps(page);
      const fits = async () =>
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await fits();
      for (const name of ["Quests", "Ways out", "Bosses", "Take"]) {
        const tab = mapTab(page, name);
        expect(await isCut(tab), name).toBe(false);
        await tab.click();
        await fits();
      }
      for (const name of ["PvP", "PvE", "Season", "Zoom in", "Make the map bigger"]) {
        expect(await isCut(mapButton(page, name)), name).toBe(false);
      }
      const frame = (await mapFrame(page).boundingBox())!;
      const last = (await mapButton(page, "Make the map bigger").boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(frame.y + frame.height);
      await mapTab(page, "Ways out").click();
      await mapRow(page, /^ZB-1013/).click();
      await expect(mapsCard(page)).toBeVisible();
      await fits();
    });
  });
}
