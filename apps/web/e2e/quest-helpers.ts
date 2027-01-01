import type { Page } from "@playwright/test";
import type { PlayerProfile, QuestLog } from "@tarkov/data";
import { LL2_PROFILE } from "../src/test/m4a1-24.js";
import { DESIGN_QUEST_LOG } from "../src/test/quest-player.js";
import { expect } from "./upstream.js";

export const questSearch = (page: Page) =>
  page.getByRole("searchbox", { name: "Search all quests" });
export const questList = (page: Page) => page.getByRole("region", { name: "Quests" });
/** The button that is a quest's row. */
export const questRow = (page: Page, name: string) =>
  questList(page)
    .getByRole("listitem")
    .getByRole("button")
    .filter({ has: page.getByText(name, { exact: true }) })
    .and(page.locator("[id^=quest-]"));
export const whatChanged = (page: Page) => page.getByRole("status", { name: "What changed" });

/** Open the page as the design's player, or with another log or profile. */
export async function openQuests(
  page: Page,
  log: QuestLog = DESIGN_QUEST_LOG,
  profile: PlayerProfile = LL2_PROFILE,
): Promise<void> {
  await page.addInitScript(
    ([log, profile]) => {
      // Once: a reload keeps what the page itself has saved since.
      if (window.sessionStorage.getItem("seeded") !== null) return;
      window.sessionStorage.setItem("seeded", "yes");
      window.localStorage.setItem("tg:quest-log", log!);
      window.localStorage.setItem("tg:player-profile", profile!);
    },
    [JSON.stringify(log), JSON.stringify(profile)],
  );
  await page.goto("/quests", { waitUntil: "networkidle" });
  await expect(questSearch(page)).toBeVisible();
}

/** The quests the browser has as the player's own. */
export const addedQuests = (page: Page) =>
  page.evaluate(
    () => (JSON.parse(localStorage.getItem("tg:quest-log") ?? "{}") as Partial<QuestLog>).active,
  );
