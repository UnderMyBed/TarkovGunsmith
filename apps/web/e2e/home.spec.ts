import { DESIGN_GATE, DESIGN_LOG } from "../src/features/hideout/testing.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../src/test/m4a1-24.js";
import { DESIGN_QUEST_LOG } from "../src/test/quest-player.js";
import { homeBlock, homeTitle, openHome } from "./home-helpers.js";
import { ITEMS_URL } from "./hideout-helpers.js";
import { test, expect } from "./upstream.js";

/** `/`, for a player with everything, with little, with nothing, and on a first visit. */

// Each test sets its own player.
test.use({ playerProfile: "fresh" });

const FULL = {
  profile: LL2_PROFILE,
  quests: DESIGN_QUEST_LOG,
  hideout: DESIGN_LOG,
  builds: [{ weaponId: M4A1, attachments: { ...M4A1_24 } }],
};
const KEEP = "Keep these if you find them";

test("says what to do, take, keep, build and load", async ({ page }) => {
  await openHome(page, FULL);
  await expect(homeTitle(page)).toHaveText("Next raid: Customs");
  await expect(page.getByText("8 of your 20 quests are here")).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: /The Extortionist/ }).first()).toBeVisible();
  await expect(main.getByRole("heading", { name: "Take with you" })).toBeVisible();
  await expect(homeBlock(page, KEEP)).toContainText("Graphics card");
  await expect(homeBlock(page, "Hideout")).toContainText("Ready to build");
  const builds = homeBlock(page, "Your builds");
  await expect(builds.getByText(/^Load/)).toContainText("to kill");
  await expect(builds).toContainText("₽");
  await expect(builds).toContainText("Gunsmith - MP-133");
  // Nothing is asked for that is there.
  await expect(main.getByRole("link", { name: /Set your hideout/ })).toHaveCount(0);
});

test("each row opens what it names, on the map shown", async ({ page }) => {
  await openHome(page, FULL);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Reserve/ }).click();
  await expect(homeTitle(page)).toHaveText("Next raid: Reserve");
  await main
    .getByRole("link", { name: /Reserve Expert/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/quests\?quest=reserve-expert/);
  await expect(page.getByRole("complementary", { name: "Chosen quest" })).toContainText(
    "Reserve Expert",
  );
  await page.goBack();
  // The map picked is still there.
  await expect(homeTitle(page)).toHaveText("Next raid: Reserve");
  await main.getByRole("link", { name: "Open the map" }).click();
  await expect(page).toHaveURL(/\/maps\?map=reserve/);
  await expect(page.getByRole("button", { name: /^Reserve/, pressed: true })).toBeVisible();
  await page.goBack();
  await homeBlock(page, "Hideout")
    .getByRole("link", { name: /Rest Space 3/ })
    .click();
  await expect(page.getByRole("complementary", { name: "Details" })).toContainText(
    "Mark level 3 built",
  );
});

test("with quests only, asks for the rest and gives rounds to buy, without prices", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await openHome(page, {
    profile: LL2_PROFILE,
    quests: { ...DESIGN_QUEST_LOG, active: ["courtesy-visit", "big-sale"] },
  });
  await expect(homeTitle(page)).toHaveText(/^Next raid: /);
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: /Set your hideout/ })).toBeVisible();
  await expect(main.getByRole("link", { name: /Build a gun/ })).toBeVisible();
  await expect(homeBlock(page, "Best rounds you can buy now")).toContainText("to kill");
  await expect(homeBlock(page, "Your builds")).toHaveCount(0);
  expect(asked.filter((url) => url.startsWith(ITEMS_URL))).toEqual([]);
  expect(asked.filter((url) => url.includes("builder-snapshot"))).toEqual([]);
});

test("a first visit sets a level and traders, and then says how to go on", async ({ page }) => {
  await openHome(page, {});
  await expect(homeTitle(page)).toHaveText("Know what to do next in Tarkov");
  const main = page.getByRole("main");
  await main.getByRole("textbox", { name: "Your level" }).fill("26");
  await main.getByRole("radio", { name: "LL2" }).click();
  await main.getByRole("button", { name: "Save" }).click();
  await expect(homeTitle(page)).toHaveText("What are you working on?");
  await expect(homeTitle(page)).toBeFocused();
  await expect(page.getByRole("banner")).toContainText("Level 26");
  await page.reload();
  await expect(homeTitle(page)).toHaveText("What are you working on?");
  await main.getByRole("link", { name: /^Customs/ }).click();
  await expect(page).toHaveURL(/\/maps\?map=customs/);
});

test("one file that doesn't load leaves the other blocks", async ({ page }) => {
  let fails = true;
  await page.route("**/data/hideout*.json", (route) => (fails ? route.abort() : route.fallback()));
  await openHome(page, { ...FULL, profile: DESIGN_GATE });
  await expect(homeTitle(page)).toHaveText("Next raid: Customs");
  const hideout = homeBlock(page, "Hideout");
  await expect(hideout).toContainText("This didn’t load", { timeout: 15_000 });
  await expect(homeBlock(page, KEEP)).toContainText("Graphics card");
  const partial = page.getByText("Your hideout didn’t load, so this is not the whole list.");
  await expect(partial).toBeVisible();
  fails = false;
  await hideout.getByRole("button", { name: "Try again" }).click();
  await expect(hideout).toContainText("Ready to build");
  await expect(partial).toHaveCount(0);
  // The button is gone, and the focus is still at what it brought.
  await expect(page.locator(":focus")).toContainText("Ready to build");
});

test("quests and what to take show without the maps", async ({ page }) => {
  let fails = true;
  await page.route("**/data/maps*.json", (route) => (fails ? route.abort() : route.fallback()));
  await openHome(page, FULL);
  const main = page.getByRole("main");
  await expect(main.getByText("The map didn’t load.")).toBeVisible({ timeout: 15_000 });
  await expect(homeTitle(page)).toHaveText("Next raid: Customs");
  await expect(main.getByRole("link", { name: /The Extortionist/ }).first()).toBeVisible();
  await expect(main.getByText("MS2000 Marker", { exact: true })).toBeVisible();
  fails = false;
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByRole("link", { name: /^Customs map, with/ })).toBeVisible();
  await expect(page.locator(":focus")).toContainText("Next raid: Customs");
});

test("quests and what to take don't wait for a slow map", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/data/maps*.json", async (route) => {
    await held;
    await route.fallback();
  });
  await openHome(page, FULL, "load");
  const raid = page.getByRole("region", { name: "Next raid" });
  await expect(raid.getByText("MS2000 Marker", { exact: true })).toBeVisible();
  await expect(raid.getByText("Loading the map")).toBeVisible();
  answer();
  await expect(raid.getByRole("link", { name: /^Customs map, with/ })).toBeVisible();
  await expect(raid.getByText("Loading the map")).toHaveCount(0);
});

test("with only quests that need no raid, says so, maps or not", async ({ page }) => {
  await page.route("**/data/maps*.json", (route) => route.abort());
  await openHome(page, {
    profile: LL2_PROFILE,
    quests: { ...DESIGN_QUEST_LOG, active: ["gunsmith-mp-133"] },
  });
  await expect(homeTitle(page)).toHaveText("Your quests");
  await expect(page.getByText("The map didn’t load.")).toHaveCount(0);
});
