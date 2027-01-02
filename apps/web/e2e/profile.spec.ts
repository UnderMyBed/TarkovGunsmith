import type { ConsoleMessage, Page } from "@playwright/test";
import { test, expect, expectNoLiveThirdParty, installUpstreamBoundary } from "./upstream.js";
import { expectFitted, openM4A1With24Parts, shareBuild, startBuild } from "./builder-helpers.js";
import fixtureProgression from "./fixtures/tarkovtracker-progression.json" with { type: "json" };

/**
 * The player's profile, which every page checks a build against: setting it, keeping it through a
 * reload, importing it, and taking it with the builds to another browser.
 */

// The subject is a profile being set, so nothing is seeded.
test.use({ playerProfile: "fresh" });

const level = (page: Page) => page.getByRole("textbox", { name: "Level" });
const trader = (page: Page, name: string) =>
  page.getByRole("radiogroup", { name: `${name}'s level` });
const setting = (page: Page, name: string) => page.getByRole("radiogroup", { name });
/** The header's link, which carries the profile on every page. */
const header = (page: Page) => page.getByRole("banner").getByRole("link").last();

/** Real quests: two under way, one failed, and steps done, beside what the profile holds. */
const QUEST_LOG = {
  version: 1,
  faction: "BEAR",
  active: ["debut", "shortage"],
  failed: ["chemical-part-4"],
  progress: { "59689eb886f7740d137ebfc3": 2 },
  heldDone: ["first-in-line"],
};
/** Leaves the quests a player with no profile has, once, so a reload shows what the site keeps. */
async function setQuestLog(page: Page): Promise<void> {
  await page.goto("/profile", { waitUntil: "networkidle" });
  await page.evaluate(
    (log) => localStorage.setItem("tg:quest-log", log),
    JSON.stringify(QUEST_LOG),
  );
  await page.reload({ waitUntil: "networkidle" });
}
const entry = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null") as unknown, key);

test.describe("your quests", () => {
  test("those finished without a profile move into the first one, and all go when it does", async ({
    page,
  }) => {
    await setQuestLog(page);
    await expect(setting(page, "Faction").getByRole("radio", { name: "BEAR" })).toBeChecked();
    await page.getByRole("button", { name: "Every trader at LL2" }).click();
    await page.reload({ waitUntil: "networkidle" });
    expect(await entry(page, "tg:player-profile")).toMatchObject({
      completedQuests: ["first-in-line"],
    });
    expect(await entry(page, "tg:quest-log")).toEqual({ ...QUEST_LOG, heldDone: [] });

    await setting(page, "Faction").getByRole("radio", { name: "Not set" }).check();
    await page.reload({ waitUntil: "networkidle" });
    await expect(setting(page, "Faction").getByRole("radio", { name: "Not set" })).toBeChecked();

    await page.getByRole("button", { name: "Remove my profile" }).click();
    await expect(page.getByRole("alert")).toContainText("all your quest progress");
    await page.getByRole("alert").getByRole("button", { name: "Remove my profile" }).click();
    expect(await entry(page, "tg:player-profile")).toBeNull();
    expect(await entry(page, "tg:quest-log")).toBeNull();
  });

  test("go to another browser in a backup file, which asks before replacing any there", async ({
    page,
    browser,
  }) => {
    await setQuestLog(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save a backup file" }).click();
    const file = await (await download).path();
    await expect(page.getByText("Saved your quests.")).toBeVisible();

    const context = await browser.newContext();
    try {
      const elsewhere = await context.newPage();
      const escaped = await installUpstreamBoundary(elsewhere, "fresh");
      await elsewhere.goto("/profile", { waitUntil: "networkidle" });
      await elsewhere.getByLabel("Backup file").setInputFiles(file);
      const bear = setting(elsewhere, "Faction").getByRole("radio", { name: "BEAR" });
      await expect(bear).toBeChecked();
      expect(await entry(elsewhere, "tg:quest-log")).toEqual(QUEST_LOG);

      await setting(elsewhere, "Faction").getByRole("radio", { name: "USEC" }).check();
      await elsewhere.getByLabel("Backup file").setInputFiles(file);
      await expect(elsewhere.getByText(/2 quests under way and 1 finished/)).toBeVisible();
      await expect(bear).not.toBeChecked();
      await elsewhere.getByRole("button", { name: "Use the file’s quests" }).click();
      await expect(bear).toBeChecked();
      expectNoLiveThirdParty(escaped);
    } finally {
      await context.close();
    }
  });

  test("never reach a share link, even one with the profile in it", async ({ page }) => {
    await setQuestLog(page);
    await page.getByRole("button", { name: "Every trader at LL4" }).click();
    let sent = "";
    await page.route("**/api/builds", (route) => {
      sent = route.request().postData() ?? "";
      return route.fulfill({ status: 201, json: { id: "abcd2345", url: "" } });
    });
    await startBuild(page);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByRole("dialog").getByRole("checkbox").check();
    await page.keyboard.press("Escape");
    await shareBuild(page);
    // The profile is in it, with the finished quest that unlocks its offers, and nothing more.
    expect(JSON.parse(sent)).toMatchObject({
      profileSnapshot: { completedQuests: ["first-in-line"] },
    });
    for (const own of [
      "debut",
      "shortage",
      "chemical-part-4",
      "59689eb886f7740d137ebfc3",
      "BEAR",
    ]) {
      expect(sent).not.toContain(own);
    }
  });
});

/** Real stations and items, with one of each the data doesn't have. */
const HIDEOUT = {
  version: 1,
  levels: { generator: 2, security: 1, vents: 1, "a-station-no-data-has": 1 },
  items: { "5c06779c86f77426e00dd782": 6, "5d1b2fa286f77425227d1674:fir": 2, "an-old-item": 1 },
};
async function setHideout(page: Page): Promise<void> {
  await page.goto("/profile", { waitUntil: "networkidle" });
  await page.evaluate((log) => localStorage.setItem("tg:hideout", log), JSON.stringify(HIDEOUT));
  await page.reload({ waitUntil: "networkidle" });
}

test.describe("your hideout", () => {
  test("is linked to, and goes with the profile, which says so first", async ({ page }) => {
    await setHideout(page);
    await expect(page.getByRole("link", { name: "5 station levels built" })).toHaveAttribute(
      "href",
      "/hideout",
    );
    await expect(page.getByRole("button", { name: "Remove my hideout" })).toBeVisible();
    await page.getByRole("button", { name: "Every trader at LL2" }).click();
    await page.reload({ waitUntil: "networkidle" });
    expect(await entry(page, "tg:hideout")).toEqual(HIDEOUT);

    await page.getByRole("button", { name: "Remove my profile" }).click();
    await expect(page.getByRole("alert")).toContainText("your hideout");
    await page.getByRole("alert").getByRole("button", { name: "Remove my profile" }).click();
    await expect(page.getByText("Your profile, quests and hideout were removed.")).toBeVisible();
    expect(await entry(page, "tg:hideout")).toBeNull();
  });

  test("goes to another browser in a backup file, which asks before replacing one there", async ({
    page,
    browser,
  }) => {
    await setHideout(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save a backup file" }).click();
    const file = await (await download).path();
    await expect(page.getByText("Saved your hideout.")).toBeVisible();

    const context = await browser.newContext();
    try {
      const elsewhere = await context.newPage();
      const escaped = await installUpstreamBoundary(elsewhere, "fresh");
      await elsewhere.goto("/profile", { waitUntil: "networkidle" });
      await elsewhere.getByLabel("Backup file").setInputFiles(file);
      await expect(elsewhere.getByText("Loaded your hideout.")).toBeVisible();
      expect(await entry(elsewhere, "tg:hideout")).toEqual(HIDEOUT);

      const theirs = { version: 1, levels: { heating: 1 }, items: {} };
      await elsewhere.evaluate(
        (log) => localStorage.setItem("tg:hideout", log),
        JSON.stringify(theirs),
      );
      await elsewhere.reload({ waitUntil: "networkidle" });
      await elsewhere.getByLabel("Backup file").setInputFiles(file);
      await expect(elsewhere.getByRole("alert")).toContainText(
        "5 station levels built and 9 items put aside",
      );
      expect(await entry(elsewhere, "tg:hideout")).toEqual(theirs);
      await elsewhere.getByRole("button", { name: "Use the file’s hideout" }).click();
      await expect(elsewhere.getByRole("link", { name: "5 station levels built" })).toBeVisible();
      expect(await entry(elsewhere, "tg:hideout")).toEqual(HIDEOUT);
      expectNoLiveThirdParty(escaped);
    } finally {
      await context.close();
    }
  });

  test("never reaches a share link, even one with the profile in it", async ({ page }) => {
    await setHideout(page);
    await page.getByRole("button", { name: "Every trader at LL4" }).click();
    let sent = "";
    await page.route("**/api/builds", (route) => {
      sent = route.request().postData() ?? "";
      return route.fulfill({ status: 201, json: { id: "abcd2345", url: "" } });
    });
    await startBuild(page);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByRole("dialog").getByRole("checkbox").check();
    await page.keyboard.press("Escape");
    await shareBuild(page);
    expect(JSON.parse(sent)).toHaveProperty("profileSnapshot.level");
    const own = [...Object.keys(HIDEOUT.levels), ...Object.keys(HIDEOUT.items), "hideout"];
    for (const text of own) expect(sent).not.toContain(text);
  });
});

test.describe("your profile", () => {
  test("starts from one press, is changed setting by setting, and survives a reload", async ({
    page,
  }) => {
    await page.goto("/profile", { waitUntil: "networkidle" });
    await expect(header(page)).toHaveText("Set your level");
    // Nothing is claimed until something is set.
    await expect(trader(page, "Prapor").getByRole("radio", { checked: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Every trader at LL2" }).click();
    await expect(page.getByRole("region", { name: "Quick start" })).toHaveCount(0);
    for (const name of ["Prapor", "Therapist", "Jaeger"]) {
      await expect(trader(page, name).getByRole("radio", { name: "LL2" })).toBeChecked();
    }

    await trader(page, "Mechanic").getByRole("radio", { name: "LL3" }).check();
    await level(page).fill("26");
    await setting(page, "Use the flea market").getByRole("radio", { name: "Yes" }).check();
    await expect(header(page)).toHaveText("Level 26, traders LL2 to LL3");

    await page.reload({ waitUntil: "networkidle" });
    await expect(level(page)).toHaveValue("26");
    await expect(trader(page, "Mechanic").getByRole("radio", { name: "LL3" })).toBeChecked();
    await expect(header(page)).toHaveText("Level 26, traders LL2 to LL3");
  });

  test("keeps the level between 1 and 99", async ({ page }) => {
    await page.goto("/profile", { waitUntil: "networkidle" });
    await level(page).fill("150");
    await level(page).blur();
    await expect(level(page)).toHaveValue("99");
    await expect(page.getByRole("button", { name: "One level up" })).toBeDisabled();
    await level(page).fill("0");
    await level(page).blur();
    await expect(level(page)).toHaveValue("1");
    // Blank is not a level: the last one stays.
    await level(page).fill("");
    await level(page).blur();
    await expect(level(page)).toHaveValue("1");
  });

  test("removing it counts everything as unlocked again", async ({ page }) => {
    await page.goto("/profile", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Every trader at LL4" }).click();
    await page.getByRole("button", { name: "Remove my profile" }).click();
    await page.getByRole("alert").getByRole("button", { name: "Remove my profile" }).click();
    await expect(header(page)).toHaveText("Set your level");
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("region", { name: "Quick start" })).toBeVisible();
  });
});

test("importing from TarkovTracker sets the level and ticks the quests", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route("https://tarkovtracker.io/api/v2/progress", (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fixtureProgression),
    }),
  );
  await page.goto("/profile", { waitUntil: "networkidle" });
  await page.getByLabel("TarkovTracker token").fill("fake-token");
  await page.getByRole("button", { name: "Import", exact: true }).click();

  // The progression completes "I Need More Power", plus two quests the captures don't hold. The
  // captures hold 110, two of them BEAR's alone.
  await expect(
    page.getByText("Imported: level 25, 1 of 108 quests finished and 0 in progress."),
  ).toBeVisible();
  await expect(setting(page, "Faction").getByRole("radio", { name: "USEC" })).toBeChecked();
  await expect(level(page)).toHaveValue("25");
  await expect(page.getByLabel("I Need More Power")).toBeChecked();
  await expect(page.getByText("You’ve finished 1 of these 15.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("importing brings in steps, quests under way and failed ones, and loads the quests only then", async ({
  page,
}) => {
  await page.route("https://tarkovtracker.io/api/v2/progress", (route) =>
    route.fulfill({
      json: {
        data: {
          tasksProgress: [
            // Big Customer, and the two quests finishing it fails.
            { id: "597a171586f77405ba6887d3", complete: true },
            { id: "597a0f5686f774273b74f676", complete: true, failed: true },
            { id: "597a160786f77477531d39d2", complete: true, failed: true },
            // The BEAR version of Vitamins, which a USEC player isn't given.
            { id: "5b478eca86f7744642012254", complete: false, invalid: true },
          ],
          taskObjectivesProgress: [
            // Crisis: 9 of 20 found, none handed over. House Arrest: one place visited.
            { id: "60f028ca86abc00cdc03ab89", complete: false, count: 9 },
            { id: "60f028f85caf08029e0d6277", complete: false, count: 0 },
            { id: "63a7d767f32fa1316250c3da", complete: true },
          ],
          playerLevel: 42,
          pmcFaction: "USEC",
        },
        meta: { self: "smoke" },
      },
    }),
  );
  let loads = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/data/quests.json")) loads++;
  });
  await page.goto("/profile", { waitUntil: "networkidle" });
  expect(loads).toBe(0);
  await page.getByLabel("TarkovTracker token").fill("fake-token");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(
    page.getByText("Imported: level 42, 1 of 108 quests finished, 2 in progress and 2 failed."),
  ).toBeVisible();
  expect(loads).toBe(1);

  await page.reload({ waitUntil: "networkidle" });
  expect(await entry(page, "tg:player-profile")).toMatchObject({
    completedQuests: ["big-customer"],
  });
  expect(await entry(page, "tg:quest-log")).toEqual({
    version: 1,
    faction: "USEC",
    active: expect.arrayContaining(["crisis", "house-arrest-usec"]) as unknown,
    failed: expect.arrayContaining(["chemical-part-4", "out-of-curiosity"]) as unknown,
    progress: { "60f028f85caf08029e0d6277": 9, "63a7d767f32fa1316250c3da": 1 },
    heldDone: [],
  });
});

test("importing brings in station levels and the items put aside for the next ones", async ({
  page,
}) => {
  await page.route("https://tarkovtracker.io/api/v2/progress", (route) =>
    route.fulfill({
      json: {
        data: {
          ...fixtureProgression.data,
          // Generator 1, which needs Security 1, and 6 of the 15 bundles of wires for Generator 2.
          hideoutModulesProgress: [{ id: "5d3b396e33c48f02b81cd9f3-1", complete: true }],
          hideoutPartsProgress: [{ id: "5d3b396e33c48f02b81cd9f3-2-4", complete: false, count: 6 }],
        },
      },
    }),
  );
  await page.goto("/profile", { waitUntil: "networkidle" });
  await page.getByLabel("TarkovTracker token").fill("fake-token");
  const loaded = page.waitForRequest("**/data/hideout.json");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await loaded;
  await expect(page.getByText(/Your hideout levels came in too: 1 station built\./)).toBeVisible();
  expect(await entry(page, "tg:hideout")).toEqual({
    version: 1,
    levels: { generator: 1, security: 1 },
    items: { "5c06779c86f77426e00dd782": 6 },
  });
});

test("a backup file takes the profile and builds to another browser", async ({ page, browser }) => {
  await openM4A1With24Parts(page);
  await page.goto("/profile", { waitUntil: "networkidle" });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup file" }).click();
  const file = await (await download).path();
  await expect(page.getByText("Saved your profile and 1 build.")).toBeVisible();

  const context = await browser.newContext();
  try {
    const elsewhere = await context.newPage();
    const escaped = await installUpstreamBoundary(elsewhere, "fresh");
    await elsewhere.goto("/profile", { waitUntil: "networkidle" });
    await elsewhere.getByLabel("Backup file").setInputFiles(file);
    await expect(elsewhere.getByText("Added 1 build.")).toBeVisible();
    await expect(header(elsewhere)).toHaveText((await header(page).textContent())!);
    await elsewhere.getByRole("link", { name: "1 build", exact: true }).click();
    await elsewhere.getByRole("link", { name: "Night M4" }).click();
    await expectFitted(elsewhere, 24);
    expectNoLiveThirdParty(escaped);
  } finally {
    await context.close();
  }
});
