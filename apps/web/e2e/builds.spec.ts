import type { ConsoleMessage, Page } from "@playwright/test";
import { M4A1, M4A1_24 } from "../src/test/m4a1-24.js";
import { fixtureBuildableWeaponCount } from "./upstream-fixtures.js";
import { test, expect } from "./upstream.js";
import {
  buildName,
  card,
  choosePreset,
  EDITOR,
  expectFitted,
  gunCard,
  openM4A1With24Parts,
  renameBuild,
  startBuild,
  swapIn,
} from "./builder-helpers.js";

/**
 * The player's own builds: starting one from the picker, coming back to it, and the list they are
 * kept in. Also what the old Builder left in the browser, which has to turn up in that list.
 */

test.use({ playerProfile: "fresh" });

function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

const saved = (page: Page) => page.getByRole("list", { name: "Saved builds" });
const savedCard = (page: Page, name: string) => saved(page).getByRole("article", { name });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search guns or calibers" });
const stored = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("tg:")));

/** An M4A1 with nothing on it but `name`, as the old Builder's draft. */
const draft = (name: string, writtenAt: number, attachments: object = {}) =>
  JSON.stringify({
    draft: 1,
    writtenAt,
    build: {
      version: 6,
      weaponId: M4A1,
      attachments,
      orphaned: [],
      createdAt: "2026-12-01T00:00:00.000Z",
      name,
    },
  });

test.describe("starting a build", () => {
  test("filters by kind and by search, and opens the picked gun with the keyboard", async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await page.goto("/builds", { waitUntil: "networkidle" });
    await expect(page.getByText("None yet. Pick a gun below")).toBeVisible();
    await expect(page.getByText("Everything counts as unlocked.")).toBeVisible();
    const guns = page.getByRole("list", { name: "Guns" }).getByRole("button");
    const kinds = page.getByRole("group", { name: "Kind of gun" });
    await kinds.getByRole("button", { name: "All", exact: true }).click();
    await expect(guns).toHaveCount(fixtureBuildableWeaponCount());
    await kinds.getByRole("button", { name: "Pistols" }).click();
    await expect(gunCard(page)).toHaveCount(0);

    // `/` goes to the search, which looks through every kind.
    await page.keyboard.press("/");
    await expect(search(page)).toBeFocused();
    await page.keyboard.type("m4 5.56");
    await expect(guns).toHaveCount(1);
    await expect(page.getByText("1 gun matches “m4 5.56”")).toBeVisible();
    // All: the one filter a search leaves on.
    await expect(kinds.getByRole("button", { pressed: true })).toHaveText("All");
    for (let i = 0; i < 15 && !(await gunCard(page).evaluate((el) => el.matches(":focus"))); i++) {
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(EDITOR);
    await expect(buildName(page, "M4A1 build")).toBeVisible();
    await expect(card(page, "mod_reciever")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a search with no match says so", async ({ page }) => {
    await page.goto("/builds", { waitUntil: "networkidle" });
    await search(page).fill("zzz");
    await expect(page.getByRole("status").getByText("No gun matches “zzz”")).toBeVisible();
    await expect(page.getByRole("list", { name: "Guns" })).toHaveCount(0);
  });

  test("/ types a / in a text field", async ({ page }) => {
    await startBuild(page);
    await page.getByRole("button", { name: "Rename" }).click();
    const name = page.getByLabel("Build name");
    await expect(name).toBeFocused();
    await page.keyboard.type("a/b");
    await expect(name).toHaveValue("a/b");
  });
});

test.describe("your builds", () => {
  test("edits are kept through a reload, and the list opens the build again", async ({ page }) => {
    const errors = consoleErrors(page);
    await startBuild(page);
    await renameBuild(page, "Night raid");
    await choosePreset(page, /^Empty/);
    await swapIn(page, "mod_pistol_grip", "AR-15 Magpul MOE pistol grip (Black)");
    await expectFitted(page, 1);
    const url = page.url();

    await page.reload({ waitUntil: "networkidle" });
    await expectFitted(page, 1);
    await expect(buildName(page, "Night raid")).toBeVisible();

    await page.getByRole("navigation").getByRole("link", { name: "Builds" }).click();
    await saved(page).getByRole("link", { name: "Night raid" }).click();
    await expect(page).toHaveURL(url);
    await expectFitted(page, 1);
    expect(errors).toEqual([]);
  });

  test("two builds are kept apart", async ({ page }) => {
    await startBuild(page);
    await renameBuild(page, "First");
    await startBuild(page);
    await renameBuild(page, "Second");
    await choosePreset(page, /^Empty/);
    await expectFitted(page, 0);
    await page.goto("/builds", { waitUntil: "networkidle" });
    // Last changed first.
    await expect(saved(page).getByRole("link")).toHaveText(["Second", "First"]);
    await saved(page).getByRole("link", { name: "First" }).click();
    await expect(page.locator("[data-card-path] button[aria-label^='Lock ']")).not.toHaveCount(0);
  });

  test("a card renames, copies and deletes its build, and Undo brings it back", async ({
    page,
  }) => {
    await openM4A1With24Parts(page);
    await page.goto("/builds", { waitUntil: "networkidle" });
    await expect(savedCard(page, "Night M4")).toContainText("69.2 ergo, 68.8 recoil");
    await expect(savedCard(page, "Night M4")).toContainText("PMAG D60 needs Mechanic LL4");

    await page.getByRole("button", { name: "Rename Night M4" }).click();
    await page.keyboard.type("Labs");
    await page.keyboard.press("Enter");
    await expect(savedCard(page, "Labs")).toBeVisible();
    await page.getByRole("button", { name: "Duplicate Labs" }).click();
    await expect(savedCard(page, "Labs copy")).toBeVisible();

    await page.getByRole("button", { name: "Delete Labs", exact: true }).click();
    await expect(page.getByText("Deleted Labs", { exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(saved(page).getByRole("link", { name: "Labs", exact: true })).toBeFocused();

    await page.getByRole("button", { name: "Delete Labs copy" }).click();
    await page.reload({ waitUntil: "networkidle" });
    await expect(saved(page).getByRole("link")).toHaveText(["Labs"]);
  });

  test("a build changed in another tab is changed here too", async ({ page, context }) => {
    await openM4A1With24Parts(page);
    const other = await context.newPage();
    // The boundary the `page` fixture sets up covers that page alone.
    await other.route(
      (url) => url.hostname !== "127.0.0.1",
      (route) => route.abort(),
    );
    await other.goto("/builds/night");
    await expectFitted(other, 24);
    await choosePreset(other, /^Empty/);
    await other.getByRole("button", { name: "Replace" }).click();
    await expectFitted(other, 0);
    await expectFitted(page, 0);
  });

  test("a build that isn't in this browser says so", async ({ page }) => {
    await page.goto("/builds/nowhere", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: "This build isn’t in this browser" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Go to your builds" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Start a new one" })).toBeVisible();
  });
});

test.describe("what the old Builder kept", () => {
  test("its draft and edited shared builds become builds of yours, once", async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto("/profile", { waitUntil: "networkidle" });
    await page.evaluate(
      ([mine, edited]) => {
        localStorage.setItem("tg:builder-draft", mine!);
        localStorage.setItem("tg:builder-draft:abcd2348", edited!);
        localStorage.setItem("tg:builder-mode", "progression");
      },
      [draft("In progress", 2, M4A1_24), draft("Someone's", 1)],
    );
    // The old address of the build in progress.
    await page.goto("/builder", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/builds$/);
    await expect(saved(page).getByRole("link")).toHaveText(["In progress", "Someone's"]);
    expect((await stored(page)).filter((key) => key.startsWith("tg:builder"))).toEqual([]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(saved(page).getByRole("link")).toHaveCount(2);
    await saved(page).getByRole("link", { name: "In progress" }).click();
    await expectFitted(page, 24);
    expect(errors).toEqual([]);
  });

  test("a draft that can't be read is left alone, without a console error", async ({ page }) => {
    const errors = consoleErrors(page);
    await page.addInitScript(() => localStorage.setItem("tg:builder-draft", "{not a draft"));
    await page.goto("/builds", { waitUntil: "networkidle" });
    await expect(page.getByText("None yet. Pick a gun below")).toBeVisible();
    expect(await stored(page)).toContain("tg:builder-draft");
    expect(errors).toEqual([]);
  });
});
