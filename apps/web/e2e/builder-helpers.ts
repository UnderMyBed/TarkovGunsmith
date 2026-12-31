import type { Locator, Page } from "@playwright/test";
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

/** The labelled "Preset" dropdown under the build's stats. */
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

/** Wait for the build page to show exactly `count` fitted parts. */
export async function expectFitted(page: Page, count: number): Promise<void> {
  await expect(page.locator("[data-card-path]").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-card-path] button[aria-label^='Lock ']")).toHaveCount(count, {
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

/** The Auto build panel. */
export function autoPanel(page: Page) {
  return page.getByRole("region", { name: "Auto build", exact: true });
}

/** One of the builds Auto build offers by name: the button that opens it. */
export function autoPick(page: Page, name: string) {
  return autoPanel(page)
    .getByRole("listitem")
    .getByRole("button", { name: new RegExp(`^${name}`) });
}

/** Open Auto build on the current gun and wait for its builds. */
export async function openAutoBuild(page: Page): Promise<void> {
  await page.getByRole("tab", { name: "Auto build" }).click();
  await expect(autoPanel(page).getByRole("list", { name: "Builds to pick from" })).toBeVisible({
    timeout: 15_000,
  });
}

/** Open the Share dialog and make the link; waits for it to be copied. */
export async function shareBuild(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share this build" });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  // Refused the clipboard, as headless Chromium may, the dialog gives the link to copy by hand.
  await expect(dialog.getByLabel(/^(Link copied|Copy this link)/)).toHaveValue(/\/builder\/\w+$/);
}

/** Where a slot tree and its inspector live: one side of Compare. */
type Root = Page | Locator;

/** The slot tree's row for `path`: a `treeitem` carrying the slot path. */
export function slotRow(root: Root, path: string) {
  return root.locator(`[role="treeitem"][data-slot-path="${path}"]`);
}

/** The part fitted in the slot at `path`, as its tree row names it (absent when empty). */
export function fittedPart(root: Root, path: string) {
  return slotRow(root, path).locator("[data-fitted-part]");
}

/** Every tree row's path, in the order the tree shows them. */
export async function slotPaths(root: Root): Promise<string[]> {
  return await root
    .locator('[role="treeitem"][data-slot-path]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-slot-path") ?? ""));
}

/** Select the slot at `path` in the tree, which shows its parts in the inspector. */
export async function selectSlot(root: Root, path: string): Promise<void> {
  const row = slotRow(root, path);
  await row.click();
  await expect(row).toHaveAttribute("aria-selected", "true");
}

/** A Compare side's slot inspector: the region named "<slot> options" beside its tree. */
export function inspector(root: Root) {
  return root.getByRole("region", { name: / options$/ });
}

/** The inspector's row for the part whose text matches `name` (a part name, or its start). */
export function partRow(root: Root, name: string | RegExp) {
  return inspector(root).getByRole("list", { name: "Parts" }).getByRole("listitem").filter({
    hasText: name,
  });
}

/** A part row's action: "Fit", or "Fitted" on the part in the slot. */
export function fitButton(root: Root, name: string | RegExp) {
  return partRow(root, name).first().locator("[data-part-action]");
}
