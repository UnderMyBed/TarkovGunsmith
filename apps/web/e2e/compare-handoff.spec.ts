import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import { openSlot, partRow, selectSlot, startBuild, stat, swapOption } from "./builder-helpers.js";

/**
 * Handing a build to Compare (#258): the player's profile goes with it, so Compare prices and
 * gates both sides as the build page showed the build. With no profile, nothing is gated.
 */

// The profile is set in the test, through the one-press LL2 the profile page offers.
test.use({ playerProfile: "fresh" });

/** Peacekeeper LL3 only in the captures: open with no profile, locked on LL2. */
const ELCAN = /^ELCAN SpecterDR 1x\/4x scope(?! \()/;

/** The ELCAN's inspector row under `root`, with the receiver scope slot selected. */
async function elcanOption(root: Locator) {
  await selectSlot(root, "mod_reciever/mod_scope");
  return partRow(root, ELCAN);
}

/** Start an M4A1 and return its price once prices are in. */
async function builderCost(page: Page): Promise<string> {
  await startBuild(page);
  const cost = stat(page, "Price").locator("dd").first();
  await expect(cost).toHaveText(/^₽/, { timeout: 15_000 });
  return (await cost.textContent()) ?? "";
}

async function handOffBothSides(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Compare this build" })
    .getByRole("button", { name: "Compare", exact: true })
    .click();
  await expect(page).toHaveURL(/\/builder\/compare$/);
}

/** Side A's card: the one holding its weapon picker. */
function sideA(page: Page): Locator {
  return page.locator("div.relative.z-10", { has: page.locator("#compare-weapon-A") });
}

test.describe("Compare handoff", () => {
  test("with a profile, both sides show the build page's price and lock state", async ({
    page,
  }) => {
    await page.goto("/profile", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Every trader at LL2" }).click();

    const cost = await builderCost(page);
    expect(cost).toMatch(/^₽/);
    await openSlot(page, "mod_reciever/mod_scope");
    await expect(swapOption(page, ELCAN)).toContainText("Needs Peacekeeper LL3");

    await handOffBothSides(page);
    const row = page.getByTestId("compare-price-row");
    await expect(row.getByText(cost, { exact: true })).toHaveCount(2, { timeout: 15_000 });
    await expect(row.getByText("Reachable")).toHaveCount(2);
    await expect((await elcanOption(sideA(page))).getByText("Locked")).toBeVisible();
  });

  test("with no profile, the handed-off sides stay ungated", async ({ page }) => {
    const cost = await builderCost(page);

    await handOffBothSides(page);
    const row = page.getByTestId("compare-price-row");
    await expect(row.getByText(cost, { exact: true })).toHaveCount(2, { timeout: 15_000 });
    await expect(row.getByText("Reachable")).toHaveCount(0);
    const elcan = await elcanOption(sideA(page));
    await expect(elcan).toBeVisible();
    await expect(elcan.getByText("Locked")).toHaveCount(0);
  });

  test("Escape closes the compare dialog and returns focus to Compare", async ({ page }) => {
    await startBuild(page);

    const trigger = page.getByRole("button", { name: "Compare", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Compare this build" });
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    // Focus starts inside the dialog, on its first control.
    await expect(dialog.getByRole("radio").first()).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page).not.toHaveURL(/\/compare/);
  });
});
