import type { Page } from "@playwright/test";
import { LL2_PROFILE } from "../src/test/m4a1-24.js";
import { test, expect } from "./upstream.js";
import { openM4A1With24Parts } from "./builder-helpers.js";

/**
 * The Ammo page: the best round to buy for a gun against an armor, the ranked table, and a
 * round's details. Figures are exact: the rounds, traders and prices are the captures'.
 */

const table = (page: Page) => page.getByRole("table");
const round = (page: Page, name: string) =>
  table(page).getByRole("rowheader").getByRole("button", { name, exact: true });
const row = (page: Page, name: string) =>
  table(page)
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader").getByRole("button", { name, exact: true }),
    });
const names = (page: Page) => table(page).getByRole("rowheader").getByRole("button");
const best = (page: Page) => page.getByRole("button", { name: /^Best you can buy now/ });
const armor = (page: Page, name: string) =>
  page.getByRole("radiogroup", { name: "At someone wearing" }).getByRole("radio", { name });
const details = (page: Page) => page.getByRole("region", { name: "Round details" });

/** With the player's 24-part M4A1 saved and every trader at LL2, get to the page by its link. */
async function openAmmo(page: Page): Promise<void> {
  await openM4A1With24Parts(page);
  await page.getByRole("navigation").getByRole("link", { name: "Ammo" }).click();
  await expect(table(page)).toBeVisible();
}

test("answers for the gun of the last changed build at class 4", async ({ page }) => {
  await openAmmo(page);
  await expect(page.getByRole("button", { name: "Night M4 5.56x45" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(armor(page, "Class 4")).toBeChecked();
  await expect(best(page)).toHaveAccessibleName(/FMJ Peacekeeper LL2, ₽169 each 10 hits to kill/);
  for (const step of [
    /^7 hits to kill, M855 Needs Peacekeeper LL3/,
    /^4 hits to kill, M856A1 Needs Peacekeeper LL4/,
    /^3 hits to kill, M855A1 Craft, Workbench 3, quest/,
  ]) {
    await expect(page.getByRole("button", { name: step })).toBeVisible();
  }
  await expect(names(page)).toHaveText(
    "SSA AP,M995,M855A1,M856A1,SOST,M855,FMJ,M856,RRLP,Warmage,HP".split(","),
  );
  // The round, hits, the chance at classes 2 to 6, damage, penetration, and where to get it.
  await expect(row(page, "FMJ").getByRole("cell")).toContainText([
    "10",
    "95",
    "24",
    "0",
    "0",
    "0",
    "57",
    "23",
    "Peacekeeper LL2",
  ]);
  await expect(details(page).getByRole("heading", { name: "FMJ" })).toBeVisible();
  await expect(page.getByText(/It’s an estimate from community formulas/)).toBeVisible();
});

test("a class, a vest, a plate and wear each change the answer", async ({ page }) => {
  await openAmmo(page);
  await armor(page, "Class 6").check();
  await expect(best(page)).toHaveAccessibleName(/FMJ .* 14 hits to kill/);
  await expect(page.getByText(/^AVS with an ESAPI IV plate\./)).toBeVisible();

  // The column of a class shoots at it too.
  await page.getByRole("columnheader").getByRole("button", { name: "Class 4" }).click();
  await expect(armor(page, "Class 4")).toBeChecked();
  await expect(best(page)).toHaveAccessibleName(/10 hits to kill/);

  await page
    .getByRole("radiogroup", { name: "Armor condition" })
    .getByRole("radio", { name: "50%" })
    .check();
  await expect(best(page)).toHaveAccessibleName(/FMJ .* 6 hits to kill/);

  await page.getByRole("button", { name: "Change armor" }).click();
  await page.getByRole("combobox", { name: "Vest" }).selectOption({ label: "PACA, class 2 vest" });
  await expect(armor(page, "Class 2")).toBeChecked();
  await expect(page.getByRole("combobox", { name: "Front plate" })).toHaveCount(0);
  await expect(best(page)).toHaveAccessibleName(/FMJ .* 2 hits to kill/);
  await page.getByRole("combobox", { name: "Vest" }).selectOption({ label: "AVS, class 3 vest" });
  await expect(armor(page, "Class 3")).toBeChecked();
  const plate = page.getByRole("combobox", { name: "Front plate" });
  await plate.selectOption({ label: "Class 5, SAPI III+, ceramic, 50 durability" });
  await expect(armor(page, "Class 5")).toBeChecked();
  await expect(best(page)).toHaveAccessibleName(/FMJ .* 7 hits to kill/);
  await armor(page, "No armor").check();
  await expect(page.getByText(/^Nothing in the way/)).toBeVisible();
  await expect(best(page)).toHaveAccessibleName(/Warmage .* 1 hit to kill/);
});

test("a search finds a gun's rounds, and the switch keeps what can be bought", async ({ page }) => {
  await openAmmo(page);
  const search = page.getByRole("searchbox", { name: "Search all rounds" });
  await search.fill("pm");
  await expect(table(page).getByRole("rowheader").filter({ hasText: "9x18" })).not.toHaveCount(0);
  await search.fill("night m4");
  await expect(names(page)).toHaveCount(11);
  await expect(best(page)).toHaveCount(0);
  await search.fill("");
  await page.getByRole("switch", { name: "Only ones I can buy" }).click();
  await expect(names(page)).toHaveText(["FMJ", "M856", "RRLP", "Warmage", "HP"]);
  // A step the switch hides still opens.
  await page.getByRole("button", { name: /M856A1 Needs/ }).click();
  await expect(details(page).getByRole("heading", { name: "M856A1" })).toBeVisible();
  await expect(row(page, "M856A1")).toBeVisible();
});

test("the best buy follows the profile", async ({ page }) => {
  await openAmmo(page);
  await expect(best(page)).toHaveAccessibleName(/FMJ/);
  await page
    .getByRole("banner")
    .getByRole("link", { name: /^Level 26/ })
    .click();
  await page
    .getByRole("radiogroup", { name: "Peacekeeper's level" })
    .getByRole("radio", { name: "LL3" })
    .check();
  await page.getByRole("navigation").getByRole("link", { name: "Ammo" }).click();
  await expect(best(page)).toHaveAccessibleName(/M855 Peacekeeper LL3, ₽357 each 7 hits to kill/);
});

test("works by keyboard alone, and focus stays where it is", async ({ page }) => {
  await openAmmo(page);
  await armor(page, "Class 4").focus();
  await page.keyboard.press("ArrowRight");
  await expect(armor(page, "Class 5")).toBeChecked();
  await expect(armor(page, "Class 5")).toBeFocused();

  const change = page.getByRole("button", { name: /^(Change armor|Done)$/ });
  await change.focus();
  await page.keyboard.press("Enter");
  await expect(change).toHaveText("Done");
  await expect(change).toBeFocused();

  const pen = page.getByRole("columnheader", { name: "Pen" });
  await pen.getByRole("button").focus();
  await page.keyboard.press("Space");
  await expect(pen).toHaveAttribute("aria-sort", "descending");
  await expect(pen.getByRole("button")).toBeFocused();
  await expect(names(page).first()).toHaveText("SSA AP");

  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(round(page, "SSA AP")).toBeFocused();
  // What shows focus is the row, since all of it presses the button.
  await expect(row(page, "SSA AP")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(round(page, "M995")).toBeFocused();
  await expect(round(page, "M995")).toHaveAttribute("aria-pressed", "true");
  await expect(details(page).getByRole("heading", { name: "M995" })).toBeVisible();
});

test("the whole row opens a round", async ({ page }) => {
  await openAmmo(page);
  // In its middle, well away from the name.
  await row(page, "SOST").click();
  await expect(details(page).getByRole("heading", { name: "SOST" })).toBeVisible();
});

for (const width of [768, 1024, 1280, 1440]) {
  test(`fits ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openAmmo(page);
    await page.getByRole("button", { name: "Change armor" }).click();
    for (const caliber of [null, "12 gauge", "All calibers"]) {
      if (caliber !== null) {
        await page
          .getByRole("combobox", { name: "Caliber", exact: true })
          .selectOption({ label: caliber });
      }
      await expect(names(page).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      // Nothing runs out of its row.
      const over = await table(page)
        .getByRole("row")
        .evaluateAll((rows) =>
          rows
            .filter((el) =>
              [...el.children].some(
                (cell) =>
                  cell.getBoundingClientRect().right > el.getBoundingClientRect().right + 1 ||
                  cell.scrollWidth > cell.clientWidth + 1,
              ),
            )
            .map((el) => el.textContent),
        );
      expect(over).toEqual([]);
    }
  });
}

test.describe("on a first visit", () => {
  test.use({ playerProfile: "fresh" });

  test("counts everything as unlocked, says so, and starts on 5.56x45", async ({ page }) => {
    await page.goto("/ammo", { waitUntil: "networkidle" });
    await expect(page.getByRole("combobox", { name: "Caliber" })).toHaveValue("Caliber556x45NATO");
    await expect(page.getByText(/^Everything a trader sells counts as unlocked/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Best a trader sells M856A1/ })).toBeVisible();
  });
});

test("says so when the data doesn't load, and tries again", async ({ page }) => {
  await page.addInitScript(
    (profile) => localStorage.setItem("tg:player-profile", profile),
    JSON.stringify(LL2_PROFILE),
  );
  let fails = true;
  await page.route("**/data/ammo.json", (route) =>
    fails ? route.fulfill({ status: 503, body: "" }) : route.fallback(),
  );
  await page.goto("/ammo");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  fails = false;
  await again.click();
  await expect(best(page)).toHaveAccessibleName(/FMJ/);
});
