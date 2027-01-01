import type { ConsoleMessage, Page } from "@playwright/test";
import { test, expect } from "./upstream.js";
import {
  buildName,
  card,
  cardButton,
  expectFitted,
  expectLocked,
  fittedNames,
  HANDGUARD,
  MK10,
  openM4A1With24Parts,
  openSlot,
  startBuild,
  stat,
  swapOption,
  swapPanel,
} from "./builder-helpers.js";

/**
 * The build page (#327) on the 24-part M4A1 it is designed against: swapping a part that clashes
 * with others, setting those aside, undoing it, and refitting them; and all of it by keyboard.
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

test.describe("Build page", () => {
  test("all 24 parts and every open slot show on one screen, each picture whole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openM4A1With24Parts(page);
    const cards = page.locator("[data-card-path]");
    await expect(cards).toHaveCount(27);
    const outside = await cards.evaluateAll((els) =>
      els.flatMap((el) => {
        const { right, bottom } = el.getBoundingClientRect();
        return right <= innerWidth && bottom <= innerHeight
          ? []
          : [el.getAttribute("data-card-path")];
      }),
    );
    expect(outside).toEqual([]);

    await expect(cards.locator("img")).toHaveCount(24);
    const cropped = await cards.locator("img").evaluateAll((imgs) =>
      imgs.flatMap((img) => {
        const tile = img.parentElement!.getBoundingClientRect();
        const { top, bottom } = img.getBoundingClientRect();
        return top >= tile.top && bottom <= tile.bottom ? [] : [img.getAttribute("src")];
      }),
    );
    expect(cropped).toEqual([]);

    // Laid out the way the gun is: the muzzle at the left, the stock at the right.
    const x = async (path: string) => (await card(page, path).boundingBox())!.x;
    const order = ["mod_reciever/mod_barrel", HANDGUARD, "mod_pistol_grip", "mod_stock"];
    const xs = await Promise.all(order.map(x));
    expect(xs.every((at, i) => i === 0 || at > xs[i - 1]!)).toBe(true);
  });

  test("a clashing swap asks, sets parts aside, undoes, and refits everything", async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await openM4A1With24Parts(page);
    await expect(buildName(page, "Night M4")).toBeVisible();
    const before = await fittedNames(page);
    const ergo = stat(page, "Ergonomics").locator("dd").first();
    await expect(ergo).toHaveText("69.2");

    await openSlot(page, HANDGUARD);
    const mk10 = swapOption(page, MK10);
    await expect(mk10).toContainText("Takes off 10 other parts");
    await mk10.getByRole("button", { name: /^Fit / }).click();
    const ask = page.getByRole("alertdialog", { name: "10 parts come off if you fit the MK10 RL" });
    await expect(ask).toBeVisible();
    // Asking changes nothing yet.
    await expectFitted(page, 24);
    await ask.getByRole("button", { name: "Fit it, set 11 aside" }).click();
    await expectFitted(page, 14);
    await expect(ergo).toHaveText("59.5");
    const tray = page.getByRole("region", { name: "Set aside" });
    await expect(tray).toContainText("LVOA-S");

    // Undo brings the build back and empties the tray.
    await page.getByRole("button", { name: "Undo" }).click();
    await expectFitted(page, 24);
    await expect(tray).toHaveCount(0);
    expect(await fittedNames(page)).toEqual(before);

    // Swap again; this time refitting the old handguard brings back everything that sat on it.
    await mk10.getByRole("button", { name: /^Fit / }).click();
    await ask.getByRole("button", { name: "Fit it, set 11 aside" }).click();
    await expectFitted(page, 14);
    await tray.getByRole("button", { name: "Refit LVOA-S" }).click();
    await expectFitted(page, 24);
    expect(await fittedNames(page)).toEqual(before);
    await expect(ergo).toHaveText("69.2");
    expect(errors).toEqual([]);
  });

  test("the keyboard reaches a part, finds another, fits it and comes back", async ({ page }) => {
    await openM4A1With24Parts(page);
    await cardButton(page, "mod_pistol_grip").focus();
    await page.keyboard.press("ArrowUp");
    await expect(cardButton(page, "mod_pistol_grip")).not.toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(cardButton(page, "mod_pistol_grip")).toBeFocused();
    await page.keyboard.press("Enter");
    const panel = swapPanel(page);
    await expect(panel).toBeFocused();

    await panel.getByRole("searchbox").focus();
    await page.keyboard.type("moe pistol grip (black)");
    const fit = swapOption(page, "Magpul MOE pistol grip (Black)").getByRole("button");
    for (let i = 0; i < 9 && !(await fit.evaluate((b) => b === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(fit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(card(page, "mod_pistol_grip")).toContainText("MOE");
    await expect(panel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cardButton(page, "mod_pistol_grip")).toBeFocused();

    // Back into the panel, whose first button locks the part.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expectLocked(page, "mod_pistol_grip");
  });

  test("fitting a barrel opens its own slots, the gas block it needs included", async ({
    page,
  }) => {
    await startBuild(page);
    const gasBlock = "mod_reciever/mod_barrel/mod_gas_block";
    await openSlot(page, "mod_reciever/mod_barrel");
    await page.getByRole("button", { name: "Take off" }).click();
    await expect(card(page, gasBlock)).toHaveCount(0);
    await swapOption(page, /10\.3 inch barrel/)
      .getByRole("button", { name: /^Fit / })
      .click();
    await expect(cardButton(page, gasBlock)).toHaveAccessibleName(/^Add gas block, /);
  });
});
