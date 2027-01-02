import type { Page } from "@playwright/test";
import fixtureProgression from "./fixtures/tarkovtracker-progression.json" with { type: "json" };
import { DESIGN_LOG } from "../src/features/hideout/testing.js";
import { DESIGN_QUEST_LOG } from "../src/test/quest-player.js";
import {
  aimFor,
  hideoutDetails,
  hideoutList,
  hideoutMessage,
  hideoutRow,
  hideoutSearch,
  hideoutView,
  ITEMS_URL,
  openHideout,
  storedHideout,
  tile,
} from "./hideout-helpers.js";
import { test, expect } from "./upstream.js";
import { upstreamFixtureBody } from "./upstream-fixtures.js";

/**
 * The Hideout page: what to build, what it takes and what to craft, and keeping the levels and
 * counts. Stations, items and crafts are exact: they are the captures'. Phone behaviour is in
 * `phone.spec.ts`.
 */

// Each test sets its own player, and a reload must keep what the page did to them.
test.use({ playerProfile: "fresh" });

const rest = "upgrade-rest-space-3";
const vents = "upgrade-vents-3";
const pricesReady = (page: Page) => expect(page.getByText(/^Prices as of/)).toBeVisible();

test("a first visit asks for the levels, and then shows what to build", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Hideout" }).click();
  const setup = page.getByRole("region", { name: "Set what you have built" });
  await expect(setup).toBeVisible();
  await expect(setup.getByRole("group")).toHaveCount(27);
  await setup.getByRole("button", { name: "Intelligence Center level 1" }).click();
  await expect(hideoutMessage(page)).toContainText(/^Intelligence Center set to level 1\. Set /);
  await setup.getByRole("button", { name: "Show my upgrades" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hideout" })).toBeFocused();
  await expect(hideoutRow(page, "upgrade-intelligence-center-2")).toBeVisible();
  // A reload opens on the upgrades now.
  await page.reload();
  await expect(hideoutView(page, "Upgrades")).toHaveAttribute("aria-pressed", "true");
});

test("says what to build, get and craft", async ({ page }) => {
  await openHideout(page);
  await pricesReady(page);
  await expect(hideoutList(page).getByRole("heading", { level: 2 })).toHaveText([
    "Ready to build 2",
    /^Missing items 10/,
    "Locked behind other stations 14",
    "Only during the winter event 1",
  ]);
  await expect(hideoutDetails(page).getByRole("heading", { name: "Rest Space" })).toBeVisible();
  await expect(tile(page, "Find in raid", "Capacitors")).toContainText("2/7");
  await expect(tile(page, "Buy or find", "Bundle of wires")).toContainText("13/46");
});

test("a goal shows the way there, and stays when a link leads off it", async ({ page }) => {
  await openHideout(page);
  await aimFor(page).selectOption({ label: "Bitcoin Farm 3, 11 upgrades" });
  await expect(page.getByText(/^Bitcoin Farm 3 takes 11 upgrades/)).toBeVisible();
  await expect(hideoutList(page).getByRole("heading", { level: 2 })).toHaveText([
    "You can work on these now 4",
    "Then, in this order 7",
  ]);
  await hideoutRow(page, vents).click();
  await hideoutDetails(page).getByRole("button", { name: "Air Filtering Unit 1" }).click();
  await expect(hideoutDetails(page)).toBeFocused();
  await expect(aimFor(page)).toHaveValue("bitcoin-farm 3");
  await hideoutRow(page, "upgrade-bitcoin-farm-3").click();
  await hideoutDetails(page).getByRole("button", { name: "Stop aiming for it" }).click();
  await expect(page.getByRole("button", { name: /^Your next upgrades/ })).toBeFocused();
  await expect(hideoutList(page).getByRole("heading").first()).toHaveText("Ready to build 2");
});

test("marks a level built for one double click, and takes it back", async ({ page }) => {
  await openHideout(page);
  await hideoutRow(page, rest).click();
  await hideoutDetails(page).getByRole("button", { name: "Mark level 3 built" }).dblclick();
  await expect(hideoutMessage(page)).toContainText(
    "Rest Space is now level 3. You can now work on Library 1. Level 3’s items came off your counts.",
  );
  expect((await storedHideout(page)).levels).toEqual({ ...DESIGN_LOG.levels, "rest-space": 3 });
  await hideoutMessage(page).getByRole("button", { name: "Undo" }).click();
  await expect(hideoutRow(page, rest)).toBeFocused();
  expect(await storedHideout(page)).toEqual(DESIGN_LOG);
});

test("lowers a station with what needs it", async ({ page }) => {
  await openHideout(page);
  await hideoutRow(page, "upgrade-generator-3").click();
  const none = hideoutDetails(page).getByRole("button", { name: "Generator level 0" });
  await none.click();
  await expect(hideoutMessage(page)).toContainText(/^Generator set to not built\. Lowered /);
  await expect(none).toBeFocused();
  await expect(none).toHaveAttribute("aria-pressed", "true");
  await hideoutMessage(page).getByRole("button", { name: "Undo" }).click();
  expect(await storedHideout(page)).toEqual(DESIGN_LOG);
});

test("ticked and typed counts are still there after a reload", async ({ page }) => {
  await openHideout(page);
  await hideoutRow(page, vents).click();
  const details = hideoutDetails(page);
  await details.getByText("Car battery").click();
  await expect(details.getByRole("checkbox", { name: /^I have 4 Car battery/ })).toBeChecked();
  const motors = details.getByRole("textbox", { name: "Electric motor, how many you have" });
  await motors.fill("");
  await expect(motors).toHaveValue("");
  await motors.pressSequentially("3");
  await page.reload();
  await hideoutRow(page, vents).click();
  await expect(details.getByRole("checkbox", { name: /^I have 4 Car battery/ })).toBeChecked();
  await expect(motors).toHaveValue("3");
});

test("crafts are for the time away and the station picked", async ({ page }) => {
  await openHideout(page);
  await hideoutView(page, "Crafts").click();
  const crafts = hideoutList(page, "Crafts");
  await expect(crafts.getByRole("heading", { level: 2 }).first()).toHaveText(
    /^Best to start in each station/,
  );
  const inOneHour = page.getByRole("button", { name: "1 hour", exact: true });
  await inOneHour.click();
  await expect(inOneHour).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Station" }).selectOption({ label: "Lavatory" });
  for (const row of await crafts.locator("[id^=hideout-craft-]").all()) {
    await expect(row).toContainText("Lavatory");
  }
  await crafts.locator("[id^=hideout-craft-]").first().click();
  await expect(hideoutDetails(page).getByRole("heading", { name: "What goes in" })).toBeVisible();
});

test("a search finds stations and items, and an item leads to its crafts", async ({ page }) => {
  await openHideout(page);
  await hideoutSearch(page).fill("capacitors");
  await hideoutList(page)
    .getByRole("button", { name: /^Capacitors/ })
    .click();
  await hideoutDetails(page)
    .getByRole("button", { name: /^Workbench/ })
    .first()
    .click();
  await expect(hideoutView(page, "Crafts")).toHaveAttribute("aria-pressed", "true");
  await expect(hideoutDetails(page).getByRole("heading", { name: /^Capacitors/ })).toBeVisible();
});

test("the keyboard alone opens, counts, builds and takes back", async ({ page }) => {
  await openHideout(page);
  const focused = page.locator(":focus");
  await hideoutRow(page, rest).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(focused).toHaveText("Go to details");
  await page.keyboard.press("Enter");
  await expect(hideoutDetails(page)).toBeFocused();
  // The four levels, then the button to build.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  await expect(focused).toHaveText("Mark level 3 built");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(focused).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(focused).toBeChecked();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(hideoutMessage(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(hideoutRow(page, rest)).toBeFocused();
  expect(await storedHideout(page)).toEqual(DESIGN_LOG);
});

test("lists everything without prices when they don't load, and asks again", async ({ page }) => {
  let fails = true;
  await page.route(ITEMS_URL, (route) =>
    fails ? route.fulfill({ status: 503, body: "" }) : route.fallback(),
  );
  await openHideout(page);
  const buy = page.getByRole("region", { name: "Buy or find", exact: true });
  await expect(buy.getByText(/^No prices right now/)).toBeVisible({ timeout: 15_000 });
  await expect(buy.getByRole("button", { name: /, you have/ })).toHaveCount(6);
  await hideoutView(page, "Crafts").click();
  const crafts = hideoutList(page, "Crafts");
  await expect(crafts.getByText(/so these are by station and show no profit/)).toBeVisible();
  await expect(crafts).not.toContainText("₽");
  fails = false;
  await crafts.getByRole("button", { name: "Try again" }).click();
  await expect(crafts).toContainText("₽");
  await expect(page.locator("body")).not.toBeFocused();
});

/** The day's prices, each times `factor`, or none. */
const priced = (factor: number | null) =>
  JSON.stringify(
    JSON.parse(upstreamFixtureBody("items")!, (key, value: unknown) =>
      typeof value === "number" && ["lastLowPrice", "avg24hPrice", "priceRUB"].includes(key)
        ? factor && Math.max(1, Math.round(value * factor))
        : value,
    ),
  );

for (const [width, factor, total] of [
  [390, 1, /At least ₽5\.\d million for/],
  [390, 5 / 5.3, /At least ₽5 million for/],
  [390, 0.1, /At least ₽5\d\d,000 for/],
  [390, null, /^Nothing you can buy now\. 20 items/],
  [360, 5 / 5.3, /At least ₽5 million for/],
  [430, 5 / 5.3, /At least ₽5 million for/],
  [768, 1, /At least ₽5\.\d million for/],
  [768, null, /^Nothing you can buy now\. 20 items/],
  [1100, 1, /At least ₽5\.\d million for/],
  [1100, null, /^Nothing you can buy now\. 20 items/],
  [1440, 1, /At least ₽5\.\d million for/],
  [1440, 0.1, /At least ₽5\d\d,000 for/],
] as const) {
  test(`nothing moves when prices arrive, at ${width} px, ${String(total)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let arrive = () => {};
    const held = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(ITEMS_URL, async (route) => {
      await held;
      await route.fulfill({
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: priced(factor),
      });
    });
    await openHideout(page);
    // An upgrade that takes dollars, whose worth in roubles is only known with prices.
    await hideoutRow(page, "upgrade-intelligence-center-2").click();
    await page.evaluate(() => document.fonts.ready);
    const places = () =>
      page
        .locator("[id^=hideout-upgrade-], main input[type=checkbox], main h2")
        .evaluateAll((all) =>
          all.map((el) => {
            const { x, y, width } = el.getBoundingClientRect();
            return `${el.id || el.textContent} ${[x, y + window.scrollY, width].map(Math.round).join(" ")}`;
          }),
        );
    const before = await places();
    expect(before.length).toBeGreaterThan(30);
    arrive();
    await pricesReady(page);
    await expect(
      page.getByRole("region", { name: "Buy or find" }).locator("p:not([aria-hidden])"),
    ).toHaveText(total);
    // With nothing for sale the rows say so themselves, each on lines of its own.
    const upTo =
      factor === null ? before.findIndex((one) => one.startsWith("hideout-")) + 1 : undefined;
    expect((await places()).slice(0, upTo)).toEqual(before.slice(0, upTo));
  });
}

test("quest data is only fetched for a player with quests, whose items it then counts", async ({
  page,
}) => {
  const fetched: string[] = [];
  page.on("request", (request) => fetched.push(new URL(request.url()).pathname));
  await openHideout(page);
  await pricesReady(page);
  expect(fetched).not.toContain("/data/quests.json");
  await page.evaluate(
    (log) => localStorage.setItem("tg:quest-log", log),
    JSON.stringify(DESIGN_QUEST_LOG),
  );
  await page.reload();
  await hideoutSearch(page).fill("cpu fan");
  await hideoutList(page)
    .getByRole("button", { name: /^CPU fan/ })
    .click();
  await hideoutDetails(page).getByRole("link", { name: "Semiconductor Crisis" }).click();
  await expect(page).toHaveURL(/\/quests$/);
  expect(fetched).toContain("/data/quests.json");
});

test("shows the levels an import brought in", async ({ page }) => {
  await page.route("https://tarkovtracker.io/api/v2/progress", (route) =>
    route.fulfill({
      json: {
        data: {
          ...fixtureProgression.data,
          // Generator 1 and 6 of a part of level 2.
          hideoutModulesProgress: [{ id: "5d3b396e33c48f02b81cd9f3-1", complete: true }],
          hideoutPartsProgress: [{ id: "5d3b396e33c48f02b81cd9f3-2-4", complete: false, count: 6 }],
        },
      },
    }),
  );
  await page.goto("/hideout");
  await page.getByRole("link", { name: "Import from TarkovTracker" }).click();
  await page.getByLabel("TarkovTracker token").fill("fake-token");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText(/Your hideout levels came in too/)).toBeVisible();
  await page.locator('main a[href="/hideout"]').click();
  await hideoutRow(page, "upgrade-generator-2").click();
  await expect(hideoutDetails(page).getByText("Yours is level 1 of 3")).toBeVisible();
  await expect(hideoutDetails(page).locator('input[value="6"]')).toBeVisible();
});

test("pictures that don't load leave a blank, and the rows as they are", async ({ page }) => {
  await openHideout(page);
  const at = async () => (await hideoutRow(page, vents).boundingBox())!;
  const before = await at();
  await page.route("https://assets.tarkov.dev/**", (route) => route.fulfill({ status: 404 }));
  await page.reload();
  await expect(hideoutRow(page, vents)).toBeVisible();
  await expect(hideoutRow(page, vents).locator("img")).toHaveCount(0);
  await pricesReady(page);
  expect((await at()).height).toBe(before.height);
});
