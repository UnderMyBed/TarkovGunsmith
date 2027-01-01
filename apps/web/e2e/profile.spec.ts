import type { ConsoleMessage, Page } from "@playwright/test";
import { test, expect, expectNoLiveThirdParty, installUpstreamBoundary } from "./upstream.js";
import { expectFitted, openM4A1With24Parts } from "./builder-helpers.js";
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

  // The progression completes "I Need More Power", one of the captures' 15 quests, plus two the
  // snapshot does not hold.
  await expect(
    page.getByText("Imported: level 25, and 1 of the 15 quests that matter to a build."),
  ).toBeVisible();
  await expect(level(page)).toHaveValue("25");
  await expect(page.getByLabel("I Need More Power")).toBeChecked();
  await expect(page.getByText("You’ve finished 1 of 15.")).toBeVisible();
  expect(errors).toEqual([]);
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
