import type { Page } from "@playwright/test";
import { M4A1_24 } from "../src/test/m4a1-24.js";
import { test, expect } from "./upstream.js";
import {
  autoPanel,
  autoPick,
  card,
  expectFitted,
  openAutoBuild,
  openM4A1With24Parts,
  pickFirstWeapon,
  problems,
  shareBuild,
  stat,
} from "./builder-helpers.js";

/**
 * Auto build, with the real solver in its real worker, on the captured game data. The solver's own
 * answers are pinned in `packages/optimizer`; these check what the panel does with them.
 */

const lock = (page: Page, path: string) => card(page, path).getByRole("button", { name: /^Lock / });

const LOCKED = [
  "mod_magazine",
  "mod_reciever/mod_scope",
  "mod_reciever/mod_scope/mod_scope",
  "mod_reciever/mod_barrel",
];

test.describe("Auto build", () => {
  test("keeps the locked parts, applies a pick, shares it, and undoes it", async ({ page }) => {
    await openM4A1With24Parts(page);
    for (const path of LOCKED) await lock(page, path).click();
    const before = await stat(page, "Ergonomics").locator("dd").first().textContent();

    await openAutoBuild(page);
    await expect(autoPanel(page)).toContainText(
      "It keeps your 4 locked parts and works on the other 20.",
    );
    const pick = autoPick(page, "Highest ergonomics");
    await pick.click();
    await expect(pick).toHaveAttribute("aria-expanded", "true");
    await expect(autoPanel(page)).toContainText("It keeps the PMAG D60, which you can't buy.");
    const [, ergonomics] = /([\d.]+) ergo/.exec((await pick.textContent()) ?? "")!;
    expect(Number(ergonomics)).toBeGreaterThan(Number(before));

    await autoPanel(page).getByRole("button", { name: "Use this build" }).click();
    await expect(stat(page, "Ergonomics").locator("dd").first()).toHaveText(ergonomics!);
    for (const path of LOCKED) {
      await expect(lock(page, path)).toHaveAttribute("aria-pressed", "true");
    }

    // The applied build is the build: Share sends it, with the locked parts in it.
    let shared: { attachments: Record<string, string> } | null = null;
    await page.route("**/api/builds", (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      shared = route.request().postDataJSON() as typeof shared;
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "abcd2400", url: "/api/builds/abcd2400" }),
      });
    });
    await shareBuild(page);
    for (const path of LOCKED) expect(shared!.attachments[path]).toBe(M4A1_24[path]);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(stat(page, "Ergonomics").locator("dd").first()).toHaveText(before!);
    await expectFitted(page, 24);
  });

  test("every pick is a complete build with nothing that clashes", async ({ page }) => {
    await page.goto("/builder", { waitUntil: "networkidle" });
    await pickFirstWeapon(page);
    await openAutoBuild(page);
    await autoPanel(page).getByText("Other goals").click();
    for (const name of ["Highest ergonomics", "Lowest recoil", "Lightest", "Most accurate"]) {
      await autoPick(page, name).click();
      await autoPanel(page).getByRole("button", { name: "Use this build" }).click();
      // The page flags an empty required slot, or two parts that clash.
      await expect(problems(page)).toHaveCount(0);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
    }
  });

  test("a budget nothing fits says so, and turning it off brings the builds back", async ({
    page,
  }) => {
    await page.goto("/builder", { waitUntil: "networkidle" });
    await pickFirstWeapon(page);
    await openAutoBuild(page);
    await autoPanel(page).getByRole("checkbox", { name: "Budget limit" }).check();
    await autoPanel(page)
      .getByRole("textbox", { name: /^Most to spend/ })
      .fill("1");
    const alert = autoPanel(page).getByRole("alert");
    await expect(alert).toContainText(/costs ₽[\d,]+, over the ₽1 budget\./);
    await expect(autoPick(page, "Lowest recoil")).toHaveCount(0);
    await alert.getByRole("button", { name: "Turn off the budget limit" }).click();
    await expect(autoPick(page, "Lowest recoil")).toBeVisible();
  });

  test("works in the background: the page answers, and leaving stops it", async ({ page }) => {
    await page.goto("/builder", { waitUntil: "networkidle" });
    await pickFirstWeapon(page);
    // On the captured data every search takes milliseconds, so the worker's script is held.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let requested = 0;
    await page.route(/\/assets\/auto-build\.worker-[^/]+\.js$/, async (route) => {
      requested++;
      await held;
      await route.continue().catch(() => {});
    });
    await page.getByRole("tab", { name: "Auto build" }).click();
    await expect(autoPanel(page).getByRole("status")).toHaveText("Working out the best builds");
    await expect.poll(() => requested).toBe(1);

    await page.getByRole("tab", { name: "Swap part" }).click();
    await expect(page.getByRole("searchbox")).toBeVisible();
    release();
    await openAutoBuild(page);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("the chart picks the nearest build to where it is pressed", async ({ page }) => {
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    const points = autoPanel(page)
      .getByRole("group", { name: /^Best builds/ })
      .getByRole("button");
    const at = (await points.nth(1).boundingBox())!;
    // Beside the dot rather than on it.
    await page.mouse.click(at.x + at.width / 2, at.y - 8);
    await expect(points.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(autoPanel(page).getByRole("list", { name: "What changes" })).toBeVisible();
  });

  test("Compare opens the pick next to yours", async ({ page }) => {
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    await autoPick(page, "Highest ergonomics").click();
    await autoPanel(page).getByRole("button", { name: "Compare" }).click();
    await expect(page).toHaveURL(/\/builder\/compare$/);
    // Both sides hold a gun, and they are not the same build.
    await expect(page.getByRole("tree", { name: "Slots" })).toHaveCount(2);
    const parts = page.locator('[data-slot-path="mod_stock"] [data-fitted-part]');
    const [yours, picked] = await parts.allTextContents();
    expect(picked).not.toBe(yours);
  });

  test("the home page's link opens the first gun on it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Try Optimizer" }).click();
    await pickFirstWeapon(page);
    await expect(page.getByRole("tab", { name: "Auto build" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(autoPick(page, "Highest ergonomics")).toBeVisible();
  });
});
