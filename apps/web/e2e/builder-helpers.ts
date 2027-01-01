import type { Page } from "@playwright/test";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../src/test/m4a1-24.js";
import { expect } from "./upstream.js";

/**
 * The build pages' controls, as the specs drive them. One definition per control, so a change to
 * the markup is one edit here rather than one per spec.
 */

export const M4A1_LABEL = "Colt M4A1 5.56x45 assault rifle";

/** The card of the gun of that full name, in the picker on `/builds`. */
export function gunCard(page: Page, label: string = M4A1_LABEL) {
  return page.getByRole("list", { name: "Guns" }).getByTitle(label, { exact: true });
}

/** On `/builds`, start a build of a gun and wait for its editor. */
export async function pickGun(page: Page, label: string = M4A1_LABEL): Promise<void> {
  await page
    .getByRole("group", { name: "Kind of gun" })
    .getByRole("button", { name: "All" })
    .click();
  await gunCard(page, label).click();
  await expect(page).toHaveURL(EDITOR);
  await expect(allParts(page)).toBeVisible();
}

/** Open `/builds` and start a build of a gun, as it is sold. */
export async function startBuild(page: Page, label: string = M4A1_LABEL): Promise<void> {
  await page.goto("/builds", { waitUntil: "networkidle" });
  await pickGun(page, label);
}

/** The address of one of the player's own builds. */
export const EDITOR = /\/builds\/[\w-]+$/;

/** Every part of the build, on the editor and on a shared build alike. */
export function allParts(page: Page) {
  return page.getByRole("region", { name: "All parts" });
}

/** Answer for a shared build with `body`, and open its link. */
export async function openShared(page: Page, id: string, body: object): Promise<void> {
  await page.route(`**/api/builds/${id}`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }),
  );
  await page.goto(`/builder/${id}`, { waitUntil: "networkidle" });
  await expect(allParts(page)).toBeVisible();
}

/** From a shared build, save a copy of it and wait for its editor. */
export async function saveCopy(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Save a copy to edit" }).click();
  await expect(page).toHaveURL(EDITOR);
  await expect(page.getByRole("tab", { name: "Swap part" })).toBeVisible();
}

/** The full name of every part on a shared build, in the order it lists them. */
export async function sharedNames(page: Page): Promise<string[]> {
  return await allParts(page)
    .getByRole("listitem")
    .evaluateAll((items) => items.map((el) => el.getAttribute("title") ?? ""));
}

/** The labelled "Preset" dropdown beside the build's name. */
export function presetSelect(page: Page) {
  return page.getByRole("combobox", { name: "Preset" });
}

/** The option of the preset dropdown whose text starts with `name`. */
export function presetOption(page: Page, name: RegExp) {
  return presetSelect(page).locator("option").filter({ hasText: name });
}

/** Choose the preset whose option text starts with `name`. */
export async function choosePreset(page: Page, name: RegExp): Promise<void> {
  const value = await presetOption(page, name).getAttribute("value");
  if (value === null) throw new Error(`no preset option matching ${String(name)}`);
  await presetSelect(page).selectOption(value);
}

/** Assert the preset dropdown shows the preset whose option text starts with `name`. */
export async function expectPreset(page: Page, name: RegExp, timeout = 15_000): Promise<void> {
  await expect(presetSelect(page).locator("option:checked")).toHaveText(name, { timeout });
}

/**
 * One stat on the build page: a `dl > div` cell whose `<dt>` is `label`.
 * Its first `<dd>` is the value, the second (where there is one) the line under it.
 */
export function stat(page: Page, label: string) {
  return page
    .locator("dl > div")
    .filter({ has: page.locator("dt").getByText(label, { exact: true }) });
}

/** The build page's card for the slot at `path`, fitted or open. */
export function card(page: Page, path: string) {
  return page.locator(`[data-card-path="${path}"]`);
}

/** The card's main button, which selects the slot. */
export function cardButton(page: Page, path: string) {
  return card(page, path).getByRole("button").first();
}

/** Keep the part at `path` from Auto build, from its panel. */
export async function lockPart(page: Page, path: string): Promise<void> {
  await openSlot(page, path);
  await swapPanel(page)
    .getByRole("button", { name: /^Lock / })
    .click();
  await expectLocked(page, path);
}

/** Assert the card at `path` is marked as locked. */
export async function expectLocked(page: Page, path: string): Promise<void> {
  await expect(card(page, path).getByTestId("locked")).toBeVisible();
}

/** Wait for the build page to show exactly `count` fitted parts. */
export async function expectFitted(page: Page, count: number): Promise<void> {
  await expect(page.locator("[data-card-path]").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-card-path] button[title]")).toHaveCount(count, {
    timeout: 15_000,
  });
}

/** Every fitted part's full name, by slot path. */
export async function fittedNames(page: Page): Promise<Record<string, string>> {
  return Object.fromEntries(
    await page.locator("[data-card-path]").evaluateAll((cards) =>
      cards.flatMap((el) => {
        const name = el.querySelector("button[title]")?.getAttribute("title");
        return name ? [[el.getAttribute("data-card-path") ?? "", name] as const] : [];
      }),
    ),
  );
}

/** The panel listing what fits the selected slot. */
export function swapPanel(page: Page) {
  return page.getByRole("region", { name: /: parts that fit$/ });
}

/** The panel's row for the first part whose text matches `name`. */
export function swapOption(page: Page, name: string | RegExp) {
  return swapPanel(page)
    .getByRole("list", { name: / options$/ })
    .getByRole("listitem")
    .filter({ hasText: name })
    .first();
}

/** The slot of the handguard ten parts of the 24-part M4A1 sit on. */
export const HANDGUARD = "mod_reciever/mod_handguard";
/** A handguard that takes none of those ten. */
export const MK10 = /Alexander Arms MK10/;

/**
 * Open the 24-part M4A1 the build page is designed against, as a player at LL2 with every trader
 * has it: one of the builds saved in the browser.
 */
export async function openM4A1With24Parts(page: Page): Promise<void> {
  const build = {
    version: 6,
    weaponId: M4A1,
    attachments: M4A1_24,
    orphaned: [],
    createdAt: "2026-12-30T00:00:00.000Z",
    name: "Night M4",
  };
  const saved = { saved: 1, updatedAt: 1, build, locked: [], aside: [], bought: null };
  await page.addInitScript(
    ([profile, saved]) => {
      window.localStorage.setItem("tg:player-profile", profile!);
      // Once: a reload keeps what the page itself has saved since.
      if (window.localStorage.getItem("tg:build:night") === null) {
        window.localStorage.setItem("tg:build:night", saved!);
      }
    },
    [JSON.stringify(LL2_PROFILE), JSON.stringify(saved)],
  );
  await page.goto("/builds/night", { waitUntil: "networkidle" });
  await expectFitted(page, 24);
}

/** Select the slot at `path` on the build page. */
export async function openSlot(page: Page, path: string): Promise<void> {
  await cardButton(page, path).click();
  await expect(swapPanel(page)).toBeVisible();
}

/**
 * Select the slot at `path` and fit the first part matching `name`, unless it is fitted already;
 * agrees to setting other parts aside when asked.
 */
export async function swapIn(page: Page, path: string, name: string | RegExp): Promise<void> {
  await openSlot(page, path);
  const option = swapOption(page, name);
  await expect(option).toBeVisible();
  if ((await option.getByText("Fitted", { exact: true }).count()) === 0) {
    await option.getByRole("button", { name: /^Fit / }).click();
    const agree = page.getByRole("button", { name: /^Fit it, set \d+ aside$/ });
    if ((await agree.count()) > 0) await agree.click();
  }
  await expect(option.getByText("Fitted", { exact: true })).toBeVisible();
}

/** What is wrong with the build, as the bar over the board lists it. */
export function problems(page: Page) {
  return page.getByRole("list", { name: "Problems with this build" });
}

/** The build's name, which is the page's heading. */
export function buildName(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name, exact: true });
}

/** Rename the build in place. */
export async function renameBuild(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Build name").fill(name);
  await page.keyboard.press("Enter");
  await expect(buildName(page, name)).toBeVisible();
}

/** One of the panels of the Auto build page, by its name. */
export function autoPanel(page: Page, name: keyof typeof AUTO_PANELS) {
  return page.getByRole("region", { name: AUTO_PANELS[name], exact: true });
}
const AUTO_PANELS = {
  options: "What you want",
  builds: "Best builds",
  result: "The build you picked",
  parts: "Parts in this build",
} as const;

/** One of the builds Auto build offers by name: the button that picks it. */
export function autoPick(page: Page, name: string) {
  return autoPanel(page, "builds")
    .getByRole("group", { name: "Builds to start from" })
    .getByRole("button", { name: new RegExp(`^${name}`) });
}

/** What the build Auto build has picked has for a stat. */
export function autoFigure(page: Page, label: string) {
  return autoPanel(page, "result")
    .getByRole("row", { name: new RegExp(`^${label}`) })
    .getByRole("cell")
    .last();
}

/** Wait for Auto build to have found its builds. */
export async function expectAutoBuilds(page: Page): Promise<void> {
  await expect(
    autoPanel(page, "builds").getByRole("heading", { name: /best builds, from|best at both/ }),
  ).toBeVisible({ timeout: 15_000 });
}

/** Open Auto build on the current gun and wait for its builds. */
export async function openAutoBuild(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Auto build", exact: true }).click();
  await expectAutoBuilds(page);
}

/** Make the picked build the build, which goes back to it. */
export async function applyAutoBuild(page: Page): Promise<void> {
  await autoPanel(page, "result").getByRole("button", { name: "Use this build" }).click();
  await expect(allParts(page)).toBeVisible();
}

/** Open the Share dialog and make the link; waits for it to be copied. */
export async function shareBuild(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share this build" });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  // Refused the clipboard, as headless Chromium may, the dialog gives the link to copy by hand.
  await expect(dialog.getByLabel(/^(Link copied|Copy this link)/)).toHaveValue(/\/builder\/\w+$/);
}
