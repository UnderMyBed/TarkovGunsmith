import type { Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import { EDITOR, openSlot, startBuild, swapOption } from "./builder-helpers.js";

/**
 * Quest gating (#224), on the captures. Peacekeeper sells the Magpul PRS GEN3 stock at LL3
 * once "I Need More Power" is done; nothing else sells it. The M4A1's default preset fits a
 * Colt carbine buffer tube, whose stock slot takes it.
 *
 * With "Check quests" off, the quests gating an offer at the profile's loyalty level count as
 * done, and the part says so. With it on, the quest has to be ticked on the profile, which lists
 * the captures' quests: the four that gate gear, and Gunsmith ones.
 */

const PROFILE_KEY = "tg:player-profile";
const PRS = "AR-15 Magpul PRS GEN3 stock (Black)";
const LL4 = {
  prapor: 4,
  therapist: 4,
  skier: 4,
  peacekeeper: 4,
  mechanic: 4,
  ragman: 4,
  jaeger: 4,
};

test.use({ playerProfile: "fresh" });

async function seedProfile(page: Page, mode: "basic" | "advanced"): Promise<void> {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
    PROFILE_KEY,
    JSON.stringify({ mode, traders: LL4, flea: false, level: 40 }),
  ] as const);
}

/** The PRS GEN3 among what fits the buffer tube's own stock slot, on a new M4A1. */
async function prsOption(page: Page) {
  await startBuild(page);
  await openSlot(page, "mod_stock/mod_stock_000");
  return swapOption(page, PRS);
}

test.describe("quest gating", () => {
  test("without quest checks, assumes the quest at the offer's level and says so", async ({
    page,
  }) => {
    await seedProfile(page, "basic");
    await expect(await prsOption(page)).toContainText("Peacekeeper LL3 after I Need More Power, ₽");
    await page.goto("/profile");
    await expect(
      page.getByRole("radiogroup", { name: "Check quests" }).getByRole("radio", { name: "No" }),
    ).toBeChecked();
    await expect(page.getByRole("list", { name: "Quests" })).toHaveCount(0);
  });

  test("with them, locks it on the quest, and ticking the quest unlocks it", async ({ page }) => {
    await seedProfile(page, "advanced");
    await expect(await prsOption(page)).toContainText("Needs the quest I Need More Power");

    await page
      .getByRole("banner")
      .getByRole("link", { name: /^Level 40/ })
      .click();
    // The captures' quests: four that gate gear, two that gate a round, the Gunsmith ones,
    // and those before them.
    await expect(page.getByText("You’ve finished 0 of these 15.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Quests" }).getByRole("checkbox")).toHaveCount(15);
    await page.getByLabel("I Need More Power").check();
    await expect(page.getByText("You’ve finished 1 of these 15.")).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(EDITOR);
    await openSlot(page, "mod_stock/mod_stock_000");
    await expect(swapOption(page, PRS)).toContainText("Peacekeeper LL3, ₽");
  });
});
