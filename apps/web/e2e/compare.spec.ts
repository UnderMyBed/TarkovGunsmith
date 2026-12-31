import type { Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import {
  EDITOR,
  buildName,
  expectFitted,
  openM4A1With24Parts,
  pickGun,
  swapIn,
} from "./builder-helpers.js";
import { M4A1 } from "../src/test/m4a1-24.js";

/**
 * Compare: two builds side by side, to look at. It is opened from a build and from Auto build
 * (`auto-build.spec.ts`), and shared as a link of its own.
 */

const GRIP = "mod_pistol_grip";
const CREATED = "2026-04-21T00:00:00.000Z";

const side = (page: Page, which: "Left" | "Right") =>
  page.getByRole("region", { name: `${which} build` });
const stats = (page: Page) => page.getByRole("region", { name: "Stats" });
const parts = (page: Page) => page.getByRole("region", { name: "Parts that differ" });
const statRow = (page: Page, label: string) =>
  stats(page)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: label, exact: true }) });

/** From the open build, compare it with a preset of its gun. */
async function compareWithPreset(page: Page, name: RegExp): Promise<void> {
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page).toHaveURL(/\/builder\/compare$/);
  await page.getByRole("list", { name: "Presets" }).getByRole("button", { name }).click();
  await expect(stats(page)).toBeVisible();
}

test.describe("Compare", () => {
  test("sets a 24-part build against a preset, and is still there after a reload", async ({
    page,
  }) => {
    await openM4A1With24Parts(page);
    await compareWithPreset(page, /^2k17 NY/);

    await expect(side(page, "Left")).toContainText("24 parts, yours");
    await expect(side(page, "Right")).toContainText("21 parts");
    await expect(statRow(page, "Vertical recoil")).toContainText("Same");
    await expect(statRow(page, "Ergonomics")).toContainText(/worse|better/);
    // The magazine is on both, and Mechanic sells it at LL4 only.
    await expect(stats(page)).toContainText("Neither price includes PMAG D60 (needs Mechanic LL4)");
    await expect(parts(page).getByRole("heading", { name: "3 parts differ" })).toBeVisible();
    await expect(parts(page)).toContainText("The other 21 are the same");

    await page.reload({ waitUntil: "networkidle" });
    await expect(parts(page).getByRole("heading", { name: "3 parts differ" })).toBeVisible();

    // An edit to the player's own build shows here: the comparison reads it as it stands.
    await page.getByRole("link", { name: "Back to the build" }).click();
    await expect(page).toHaveURL(/\/builds\/night$/);
    await swapIn(page, GRIP, /A2/);
    await page.goBack();
    await expect(parts(page).getByRole("heading", { name: "4 parts differ" })).toBeVisible();
  });

  test("Use this one saves a preset as a new build and leaves yours alone", async ({ page }) => {
    await openM4A1With24Parts(page);
    await compareWithPreset(page, /^2k17 NY/);
    await side(page, "Right").getByRole("button", { name: "Use M4A1 2k17 NY" }).click();
    await expect(page).toHaveURL(EDITOR);
    await expect(buildName(page, "M4A1 2k17 NY")).toBeVisible();
    await expectFitted(page, 21);

    await page.goto("/builds/night", { waitUntil: "networkidle" });
    await expectFitted(page, 24);
  });

  test("is worked by keyboard: Change, Cancel, and another pick", async ({ page }) => {
    await openM4A1With24Parts(page);
    await compareWithPreset(page, /^2k17 NY/);
    const change = side(page, "Right").getByRole("button", { name: /^Change / });
    await expect(change).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Change M4A1 2k17 NY" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(change).toBeFocused();
    await page.keyboard.press("Enter");
    const sopmod = page
      .getByRole("list", { name: "Presets" })
      .getByRole("button", { name: /^SOPMOD II/ });
    await sopmod.focus();
    await page.keyboard.press("Enter");
    await expect(side(page, "Right").getByRole("heading")).toHaveText("M4A1 SOPMOD II");
    await expect(change).toBeFocused();
  });

  test("shares a comparison, and its link opens the same two builds", async ({ page }) => {
    await openM4A1With24Parts(page);
    await compareWithPreset(page, /^2k17 NY/);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Share this comparison" });
    await dialog.getByRole("button", { name: "Copy link" }).click();
    const link = dialog.getByRole("textbox");
    await expect(link).toHaveValue(/\/builder\/compare\/[a-z2-9]{8}$/);

    await page.goto(await link.inputValue(), { waitUntil: "networkidle" });
    await expect(page.getByText("Shared comparison")).toBeVisible();
    await expect(side(page, "Left").getByRole("heading")).toHaveText("Night M4");
    await expect(parts(page).getByRole("heading", { name: "3 parts differ" })).toBeVisible();
    // Its builds are copies: the reader saves one to keep it.
    await expect(side(page, "Left").getByRole("button", { name: "Use Night M4" })).toBeVisible();
  });

  test("makes one link at a time, and says when no more can be made", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let asked = 0;
    await page.route("**/api/pairs", async (route) => {
      asked++;
      await held;
      await route.fulfill({ status: 429, body: "Rate limited" });
    });
    await openM4A1With24Parts(page);
    await compareWithPreset(page, /^2k17 NY/);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Share this comparison" });
    await dialog.getByRole("button", { name: "Copy link" }).click();
    await expect(dialog.getByRole("button", { name: "Making the link…" })).toBeDisabled();
    expect(asked).toBe(1);
    release();
    await expect(dialog.getByRole("alert")).toContainText("Try again tomorrow.");
    await expect(dialog.getByRole("button", { name: "Copy link" })).toBeEnabled();
  });

  test("opens an old comparison link, and names a part that doesn't fit its gun", async ({
    page,
  }) => {
    const pair = {
      v: 1,
      createdAt: CREATED,
      name: "From the old site",
      left: {
        version: 2,
        weaponId: M4A1,
        // A handguard with no upper receiver to hold it.
        attachments: {
          "mod_reciever/mod_handguard": "5ae30db85acfc408fb139a05",
          mod_pistol_grip: "55d4b9964bdc2d1d4e8b456e",
        },
        orphaned: [],
        createdAt: CREATED,
      },
      right: null,
    };
    await page.route("**/api/pairs/abcd2355", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pair) }),
    );
    await page.goto("/builder/compare/abcd2355", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "From the old site" })).toBeVisible();
    await expect(side(page, "Left")).toContainText("1 part");
    await expect(side(page, "Left")).toContainText("doesn't fit the gun: M4 Carbine.");

    await page.getByRole("list", { name: "Presets" }).getByRole("button").first().click();
    await expect(page).toHaveURL(/\/builder\/compare$/);
    await expect(stats(page)).toBeVisible();
  });

  test("compares two different guns", async ({ page }) => {
    await page.goto("/builds", { waitUntil: "networkidle" });
    await pickGun(page, "Makarov PM 9x18PM pistol");
    await page.getByRole("link", { name: "Builds", exact: true }).click();
    await pickGun(page);
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await page
      .getByRole("list", { name: "Your builds" })
      .getByRole("button", { name: /^PM/ })
      .click();
    await expect(statRow(page, "Weight, kg")).toContainText("better");
    await expect(parts(page).getByRole("heading", { level: 2 })).toHaveText(/\d+ parts differ/);
  });
});
