import type { Page } from "@playwright/test";
import type { HideoutLog, PlayerProfile, QuestLog } from "@tarkov/data";
import { DESIGN_GATE, DESIGN_LOG } from "../src/features/hideout/testing.js";
import { expect } from "./upstream.js";

export const ITEMS_URL = "https://json.tarkov.dev/regular/items";

export const hideoutSearch = (page: Page) => page.getByRole("searchbox", { name: /^Search/ });
export const hideoutList = (page: Page, name = "Upgrades") =>
  page.getByRole("region", { name, exact: true });
/** The button that is a row, by the start of its id after `hideout-`, as "upgrade-vents-3". */
export const hideoutRow = (page: Page, id: string) => page.locator(`[id="hideout-${id}"]`);
export const hideoutDetails = (page: Page) => page.getByRole("complementary", { name: "Details" });
export const hideoutView = (page: Page, name: string) =>
  page.getByRole("group", { name: "Show" }).getByRole("button", { name });
export const hideoutMessage = (page: Page) => page.getByLabel("What changed");
export const aimFor = (page: Page) => page.getByRole("combobox", { name: "Aim for one station" });
export const tile = (page: Page, panel: string, item: string) =>
  page
    .getByRole("region", { name: panel, exact: true })
    .getByRole("button", { name: new RegExp(`^${item}, you have`) });

/** Open the page as the design's player, or with another hideout, profile or quests. */
export async function openHideout(
  page: Page,
  {
    log = DESIGN_LOG,
    profile = DESIGN_GATE,
    quests = null,
  }: {
    log?: HideoutLog;
    profile?: PlayerProfile | null;
    quests?: QuestLog | null;
  } = {},
): Promise<void> {
  await page.addInitScript(
    (entries) => {
      // Once: a reload keeps what the page itself has saved since.
      if (window.sessionStorage.getItem("seeded") !== null) return;
      window.sessionStorage.setItem("seeded", "yes");
      for (const [key, value] of entries) {
        if (value !== "null") window.localStorage.setItem(key!, value!);
      }
    },
    [
      ["tg:hideout", JSON.stringify(log)],
      ["tg:player-profile", JSON.stringify(profile)],
      ["tg:quest-log", JSON.stringify(quests)],
    ],
  );
  await page.goto("/hideout");
  await expect(hideoutSearch(page)).toBeVisible();
}

/** What the browser has as the player's hideout. */
export const storedHideout = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("tg:hideout") ?? "null") as HideoutLog);
