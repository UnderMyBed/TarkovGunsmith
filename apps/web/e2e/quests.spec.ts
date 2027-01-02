import type { Page } from "@playwright/test";
import { LL2_PROFILE } from "../src/test/m4a1-24.js";
import { DESIGN_QUEST_LOG } from "../src/test/quest-player.js";
import { test, expect } from "./upstream.js";
import {
  addedQuests,
  openQuests,
  questList,
  questRow,
  questSearch,
  whatChanged,
} from "./quest-helpers.js";

/**
 * The Quests page: what to do, take and keep on a map, and keeping the list. Quests, steps and
 * counts are exact: they are the captures'. Phone behaviour is in `phone.spec.ts`.
 */

// Each test sets its own profile, and a reload must keep what the page did to it.
test.use({ playerProfile: "fresh" });

const details = (page: Page) => page.getByRole("complementary", { name: "Chosen quest" });
const tab = (page: Page, name: string) =>
  page.getByRole("group", { name: "Which quests" }).getByRole("button", { name });
const map = (page: Page, name: string) =>
  page.getByRole("group", { name: /^Pick a map/ }).getByRole("button", { name });
const headings = (page: Page) => questList(page).getByRole("heading", { level: 2 });
const trader = (page: Page) => page.getByRole("combobox", { name: "Trader" });

test("says what to do, take and keep on the map with most to do", async ({ page }) => {
  await openQuests(page);
  await expect(map(page, "Customs 8")).toHaveAttribute("aria-pressed", "true");
  for (const key of ["Unknown key", "Dorm room 114 key", "Tarcone Director's office key"]) {
    await expect(page.getByRole("button", { name: new RegExp(`^${key}`) })).toBeVisible();
  }
  await expect(
    page.getByRole("button", { name: "WI-FI Camera Provide Viewership ×2" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^CPU fan Semiconductor Crisis ×5/ }),
  ).toBeVisible();
  await expect(headings(page)).toHaveText([
    "On Customs 8",
    "On any map 3",
    "No raid needed 1",
    "On other maps 8",
  ]);
  await expect(questRow(page, "Shooter Born in Heaven")).toContainText("(2 of 5)");
  await expect(details(page).getByRole("heading", { name: "The Extortionist" })).toBeVisible();
  await expect(details(page).getByText("Needs Unknown key")).toBeVisible();
  await expect(details(page).getByRole("link", { name: "Full guide on the wiki" })).toHaveAttribute(
    "href",
    "https://escapefromtarkov.fandom.com/wiki/The_Extortionist",
  );

  await map(page, "Streets 5").click();
  await expect(headings(page).first()).toHaveText("On Streets of Tarkov 5");
  await expect(
    details(page).getByRole("heading", { name: "Shooter Born in Heaven" }),
  ).toBeVisible();
});

test("steps are ticked, and a reload keeps them", async ({ page }) => {
  await openQuests(page);
  await questRow(page, "Farming").click();
  const step = details(page).getByRole("checkbox", { name: /^Obtain the package/ });
  await details(page).getByText("Obtain the package of graphics cards").click();
  await expect(step).toBeChecked();
  // The key it needed isn't one to take any more.
  await expect(page.getByRole("button", { name: /^Tarcone Director/ })).toHaveCount(0);
  await questRow(page, "Night Sweep").click();
  const hooded = details(page).getByRole("group", { name: /^Locate and neutralize/ });
  await hooded.getByRole("button", { name: "One more" }).click();
  await expect(hooded).toContainText("3/5");

  await page.reload({ waitUntil: "networkidle" });
  await expect(questRow(page, "Farming")).toContainText("1 of 3");
  await expect(questRow(page, "Night Sweep")).toContainText("(3 of 5)");
});

test("a finished quest is undone, or stays done on every page", async ({ page }) => {
  await openQuests(page, DESIGN_QUEST_LOG, { ...LL2_PROFILE, mode: "advanced" });
  await questRow(page, "Farming").click();
  await details(page).getByRole("button", { name: "Mark done" }).click();
  await expect(whatChanged(page)).toContainText("“Farming” is done.");
  await expect(whatChanged(page)).toBeInViewport({ ratio: 1 });
  await expect(map(page, "Customs 7")).toBeVisible();
  await whatChanged(page).getByRole("button", { name: "Undo" }).click();
  await expect(questRow(page, "Farming")).toBeFocused();
  await expect(map(page, "Customs 8")).toBeVisible();

  // This one is also in the profile's list, since it opens an offer.
  await questRow(page, "Night Sweep").click();
  await details(page).getByRole("button", { name: "Mark done" }).click();
  await page.reload({ waitUntil: "networkidle" });
  await tab(page, "Done 1").click();
  await expect(questRow(page, "Night Sweep")).toBeVisible();
  await page
    .getByRole("banner")
    .getByRole("link", { name: /^Level 26/ })
    .click();
  const finished = page.getByRole("region", { name: "Quests you’ve finished" });
  await expect(finished.getByRole("checkbox", { name: "Night Sweep" })).toBeChecked();
  await finished.getByRole("link", { name: "See all your quests" }).click();
  await expect(tab(page, "Your quests 19")).toBeVisible();
});

test("a double click changes one quest, which stays in view", async ({ page }) => {
  await openQuests(page);
  await details(page).getByRole("button", { name: "Mark done" }).dblclick();
  await expect(tab(page, "Your quests 19")).toBeVisible();
  await expect(tab(page, "Done 1")).toBeVisible();
  await expect(details(page).getByText("Skier, done")).toBeVisible();
  await questRow(page, "Farming").click();
  await details(page).getByRole("button", { name: "Remove" }).dblclick();
  await expect(tab(page, "Your quests 18")).toBeVisible();
  await expect(tab(page, "Done 1")).toBeVisible();
  await expect(details(page).getByRole("heading", { name: "Farming" })).toBeVisible();
  await tab(page, "Could start").click();
  await questList(page).getByRole("button", { name: /^Add / }).first().dblclick();
  await expect(tab(page, "Your quests 19")).toBeVisible();
});

test("adding a locked quest marks the earlier ones, and finishing it fails what it excludes", async ({
  page,
}) => {
  await openQuests(page);
  await questSearch(page).fill("chemical part 4");
  await expect(questRow(page, "Chemical - Part 4")).toContainText("Needs");
  await questList(page)
    .getByRole("button", { name: "Add Chemical - Part 4 to your quests" })
    .click();
  await expect(whatChanged(page)).toContainText("Marked 2 earlier quests done");
  await expect(whatChanged(page)).toBeFocused();
  // Part 1 was the player's own, and is one of the two.
  await expect(tab(page, "Your quests 20")).toBeVisible();
  await expect(tab(page, "Done 2")).toBeVisible();

  await questSearch(page).fill("big customer");
  await questList(page)
    .getByRole("button", { name: /^Add Big Customer/ })
    .click();
  await details(page).getByRole("button", { name: "Mark done" }).click();
  await expect(whatChanged(page)).toContainText(/fails .*“Out of Curiosity”/);
  await tab(page, "Done 5").click();
  await expect(headings(page)).toHaveText(["Done 3", "Failed 2"]);
});

test("a search looks in names, traders, steps and items, and a trader's list is theirs", async ({
  page,
}) => {
  await openQuests(page);
  await questSearch(page).fill("graphics card");
  await expect(headings(page).first()).toHaveText(/quests matching “graphics card”$/);
  await expect(questRow(page, "Semiconductor Crisis")).toContainText("Yours");
  await questSearch(page).fill("nothing (like this*");
  await expect(page.getByText(/^No quests match/)).toBeVisible();
  await questSearch(page).fill("");

  await trader(page).selectOption("Jaeger");
  await expect(questList(page).locator("[id^=quest-]")).toHaveText(/^Courtesy Visit/);
  // A thing to take shows its quest whoever it is from.
  await page.getByRole("button", { name: /^Dorm room 114 key/ }).click();
  await expect(trader(page)).toHaveValue("");
  await expect(questRow(page, "Pharmacist")).toBeFocused();
  await expect(questRow(page, "Pharmacist")).toBeInViewport();
});

test("works by keyboard alone, and focus is never lost", async ({ page }) => {
  await openQuests(page);
  await map(page, "Reserve 5").focus();
  await page.keyboard.press("Enter");
  await expect(map(page, "Reserve 5")).toBeFocused();
  await expect(headings(page).first()).toHaveText("On Reserve 5");

  await questRow(page, "Disease History").focus();
  await page.keyboard.press("Space");
  await expect(questRow(page, "Disease History")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Go to details" })).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(details(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(details(page).getByRole("button", { name: "Mark done" })).toBeFocused();
  const step = details(page).getByRole("checkbox").first();
  await step.focus();
  await page.keyboard.press("Space");
  await expect(step).toBeChecked();
  await expect(step).toBeFocused();
  await expect(questRow(page, "Disease History")).toContainText("1 of 4");

  const rows = questList(page).locator("[data-list-row] button[id^=quest-]");
  const ids = await rows.evaluateAll((all) => all.map(({ id }) => id));
  const at = ids.indexOf((await questRow(page, "Disease History").getAttribute("id"))!);
  await details(page).getByRole("button", { name: "Mark done" }).press("Enter");
  await expect(whatChanged(page)).toBeFocused();
  await whatChanged(page).getByRole("button", { name: "Close" }).press("Enter");
  // The row that took the place of the one marked done.
  await expect(rows.nth(at)).toBeFocused();
  await expect(rows.nth(at)).toBeInViewport({ ratio: 1 });

  const more = page.getByRole("button", { name: /^Show all \d+$/ }).first();
  await more.press("Enter");
  await expect(page.getByRole("button", { name: "Show fewer" })).toBeFocused();
});

test.describe("on a first visit", () => {
  test("says how to start, and adding a quest brings the maps", async ({ page }) => {
    await page.goto("/quests", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Add the quests you have in game" }),
    ).toBeVisible();
    await expect(page.getByText(/^Your level isn’t set/)).toBeVisible();
    await expect(questList(page).locator("[id^=quest-]")).toHaveCount(10);
    await questSearch(page).fill("extortionist");
    await questList(page)
      .getByRole("button", { name: /^Add The Extortionist/ })
      .click();
    await questSearch(page).fill("");
    await expect(page.getByRole("heading", { name: "Take to Customs" })).toBeVisible();
    await page.reload({ waitUntil: "networkidle" });
    await expect(questRow(page, "The Extortionist")).toBeVisible();
    expect(await addedQuests(page)).toEqual(["the-extortionist"]);
    expect(await page.evaluate(() => localStorage.getItem("tg:player-profile"))).toBeNull();
  });
});

test("the first quest added leaves the list where it is, though the maps open above it", async ({
  page,
}) => {
  await page.goto("/quests", { waitUntil: "networkidle" });
  const row = questList(page).getByRole("listitem");
  const [first, second] = [await row.nth(0).boundingBox(), await row.nth(1).textContent()];
  await questList(page).getByRole("button", { name: /^Add / }).first().click();
  await expect(whatChanged(page)).toBeVisible();
  await expect(row.nth(0)).toHaveText(second!);
  expect(Math.abs((await row.nth(0).boundingBox())!.y - first!.y)).toBeLessThanOrEqual(2);
});

test("a card that only says nothing is needed is no taller than that", async ({ page }) => {
  await openQuests(page, {
    ...DESIGN_QUEST_LOG,
    active: ["big-sale", "semiconductor-crisis", "special-equipment"],
  });
  const none = page.getByText(/^Nothing special\./);
  const card = none.locator("xpath=..");
  expect((await card.boundingBox())!.height).toBeLessThan(110);
});

for (const width of [768, 1000, 1100, 1280, 1440]) {
  test(`fits ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openQuests(page);
    await questRow(page, "Peacekeeping Mission").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(details(page)).toHaveCount(width < 1000 ? 0 : 1);
    await questSearch(page).fill("graphics card");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("says so when the data doesn't load, and tries again", async ({ page }) => {
  let fails = true;
  await page.route("**/data/quests.json", (route) =>
    fails ? route.fulfill({ status: 503, body: "" }) : route.fallback(),
  );
  await page.goto("/quests");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  fails = false;
  await again.click();
  await expect(questSearch(page)).toBeVisible();
});

for (const width of [390, 768]) {
  test(`closing the message goes on from the quest marked done, at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openQuests(page);
    const rows = questList(page).locator("[data-list-row] button[id^=quest-]");
    const next = (await rows.nth(3).getAttribute("id"))!;
    await rows.nth(2).click();
    await page.getByRole("button", { name: "Mark done" }).click();
    await whatChanged(page).getByRole("button", { name: "Close" }).click();
    await expect(page.locator(`[id="${next}"]`)).toBeFocused();
    await expect(page.locator(`[id="${next}"]`)).toBeInViewport({ ratio: 1 });
  });
}
