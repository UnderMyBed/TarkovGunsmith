import type { Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import {
  autoPanel,
  autoPick,
  choosePreset,
  expectFitted,
  openAutoBuild,
  pickFirstWeapon as pickFirst,
  stat,
} from "./builder-helpers.js";

/**
 * Guards the recoil unit contract end-to-end against the captured upstream document.
 *
 * Upstream ships `recoilModifier` as a fraction (-0.35..0). The app treated it
 * as a percent and divided by 100, so every recoil number was 100x too small —
 * mods appeared to do nothing. See docs/operations/data-api-audit.md §B.
 *
 * The Builder test below fails against the pre-fix code: a build whose recoil is really 49.5% lower
 * computed as 0.495% lower.
 *
 * These ran against LIVE upstream until issue #175 — which meant the numbers below were
 * whatever the day's document happened to contain, and the only assertions that could be
 * written were loose ranges plus a `test.skip` for "the solver found nothing today". With the
 * captures served by `upstream.ts` the figures are exact, so they are asserted exactly, and
 * the skips are gone: on this data the solver always has work to do.
 */

async function pickFirstWeapon(page: Page): Promise<string | null> {
  const name = await pickFirst(page);
  await startEmpty(page);
  return name || null;
}

/** New builds start from the weapon's default preset; these tests build from an empty weapon. */
async function startEmpty(page: Page): Promise<void> {
  await choosePreset(page, /^Empty/);
  await expectFitted(page, 0);
}

test.describe("recoil is expressed as a percentage", () => {
  test("the Builder's recoil falls by whole points once mods are attached", async ({ page }) => {
    await page.goto("/builder", { waitUntil: "networkidle" });
    const picked = await pickFirstWeapon(page);
    expect(picked, "the captured document must offer a weapon on the seeded profile").toBeTruthy();

    // Drive Auto build rather than hand-picking parts: its lowest recoil is a genuine reduction.
    await openAutoBuild(page);
    await autoPick(page, "Lowest recoil").click();
    await autoPanel(page).getByRole("button", { name: "Use this build" }).click();

    // The build's own recoil moved by whole points, not by the hundredths the 100x error left.
    for (const label of ["Vert. recoil", "Horiz. recoil"]) {
      await expect(stat(page, label).locator("dd").nth(1)).toHaveText(/^[1-9][\d.]* better$/);
    }
  });
});
