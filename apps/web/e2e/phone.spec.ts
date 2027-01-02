import type { ConsoleMessage, Locator, Page } from "@playwright/test";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../src/test/m4a1-24.js";
import { DESIGN_LOG } from "../src/features/hideout/testing.js";
import { DESIGN_QUEST_LOG } from "../src/test/quest-player.js";
import { homeBlock, homeTitle, openHome } from "./home-helpers.js";
import { test, expect } from "./upstream.js";
import { ROUTES } from "./routes.js";
import {
  aimFor,
  hideoutList,
  hideoutMessage,
  hideoutRow,
  hideoutSearch,
  hideoutView,
  openHideout,
  tile,
} from "./hideout-helpers.js";
import {
  layer,
  cancelledSwipe,
  mapButton,
  mapFrame,
  mapMarks,
  mapRow,
  mapSize,
  mapTab,
  mapsCard,
  openMaps,
  swipe,
} from "./maps-helpers.js";
import { addedQuests, openQuests, questRow, whatChanged } from "./quest-helpers.js";
import {
  autoPanel,
  autoPick,
  cardButton,
  expectAutoBuilds,
  expectFitted,
  HANDGUARD,
  MK10,
  openAutoBuild,
  openM4A1With24Parts,
  swapOption,
  swapPanel,
} from "./builder-helpers.js";

/**
 * The site at phone width (the `phone` project in `playwright.config.ts`: 390 × 844, touch,
 * mobile viewport). Every shipped route loads cleanly and fits the screen, and the Builder's
 * phone layout works: one column, where the parts and the panel that swaps one take turns.
 *
 * "Fits" is measured against the 390 px viewport, not `window.innerWidth`. On a mobile
 * viewport Chromium widens the layout viewport to whatever overflows, so `innerWidth` follows
 * the bug instead of exposing it.
 */

const PHONE_WIDTH = 390;

const FULL_PLAYER = {
  profile: LL2_PROFILE,
  quests: DESIGN_QUEST_LOG,
  hideout: DESIGN_LOG,
  builds: [{ weaponId: M4A1, attachments: { ...M4A1_24 } }],
};

function captureConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

/** How wide the page's content is, in CSS px. More than {@link PHONE_WIDTH} scrolls sideways. */
function contentWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

/**
 * Every element that does not fit the screen (#265), described so a failure names it:
 *
 * - drawn past either edge: its box, cut down by every ancestor that clips sideways, still runs
 *   outside 0–{@link PHONE_WIDTH} px. This catches what the page's scroll width cannot, such as
 *   content hanging off a card that clips it.
 * - silently clipped: it cuts its own content off sideways (`scrollWidth > clientWidth`) without
 *   an ellipsis to say so — the part names and stat values #265 found cut off at a card's edge.
 *
 * A box no wider than 1 px is visually hidden text (`sr-only`), which clips by design. An element
 * built to scroll sideways opts out explicitly with `data-x-scroll`; nothing else is excused.
 */
async function overflowing(page: Page): Promise<string[]> {
  return await page.evaluate((width) => {
    const describe = (el: Element, detail: string) => {
      const name =
        el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().replace(/\s+/g, " ");
      return `<${el.tagName.toLowerCase()}> "${name.slice(0, 60)}" ${detail}`;
    };
    const clipsX = (style: CSSStyleDeclaration) => style.overflowX !== "visible";
    const found: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;

      let left = box.left;
      let right = box.right;
      for (let up = el.parentElement; up !== null && up !== document.body; up = up.parentElement) {
        if (!clipsX(getComputedStyle(up))) continue;
        const clip = up.getBoundingClientRect();
        left = Math.max(left, clip.left);
        right = Math.min(right, clip.right);
      }
      if (right > left && (right > width + 0.5 || left < -0.5)) {
        found.push(describe(el, `is drawn from x=${left.toFixed(1)} to x=${right.toFixed(1)}`));
      }

      if (
        el instanceof HTMLElement &&
        clipsX(style) &&
        // A picture that shows a part of a bigger one.
        !el.hasAttribute("data-crop") &&
        el.clientWidth > 1 &&
        el.scrollWidth > el.clientWidth + 1 &&
        style.textOverflow !== "ellipsis" &&
        el.closest("[data-x-scroll]") === null
      ) {
        found.push(
          describe(el, `cuts off its content: ${el.scrollWidth} px in ${el.clientWidth} px`),
        );
      }
    }
    return found;
  }, PHONE_WIDTH);
}

/** Nothing scrolls sideways, and no element hangs off the screen or is cut off unannounced. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await contentWidth(page), `${where} scrolls sideways`).toBeLessThanOrEqual(PHONE_WIDTH);
  expect(await overflowing(page), `${where}: elements that do not fit`).toEqual([]);
}

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (b === null) throw new Error("element has no box");
  return b;
}

test.describe("phone width", () => {
  for (const route of ROUTES) {
    test(`${route.path} loads and fits the screen`, async ({ page }) => {
      const errors = captureConsoleErrors(page);
      await page.goto(route.path, { waitUntil: "networkidle" });
      await expect(page.getByText(route.contains, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });
      await expectFits(page, route.path);
      expect(errors, `Console errors on ${route.path}:\n${errors.join("\n")}`).toEqual([]);
    });
  }

  for (const [what, player, title] of [
    ["everything", FULL_PLAYER, "Next raid: Customs"],
    ["quests only", { profile: LL2_PROFILE, quests: DESIGN_QUEST_LOG }, "Next raid: Customs"],
    ["nothing, on a first visit", null, "Know what to do next in Tarkov"],
  ] as const) {
    test(`Home fits a player with ${what}`, async ({ page }) => {
      const errors = captureConsoleErrors(page);
      // The boundary has set a profile, which a first visit has not.
      if (player === null) await page.addInitScript(() => window.localStorage.clear());
      await openHome(page, player ?? {});
      await expect(homeTitle(page)).toHaveText(title);
      await expectFits(page, "Home");
      expect(errors).toEqual([]);
    });
  }

  test("Home says what to do and take before the map, which a link goes to", async ({ page }) => {
    await openHome(page, FULL_PLAYER);
    const main = page.getByRole("main");
    const map = main.getByRole("link", { name: /^Customs map/ });
    const doHere = await box(main.getByRole("heading", { name: "Do here" }));
    const take = await box(main.getByRole("heading", { name: "Take with you" }));
    expect(doHere.y).toBeLessThan(take.y);
    expect(take.y).toBeLessThan((await box(map)).y);
    await main.getByRole("link", { name: "See the map" }).tap();
    await expect(map).toBeInViewport();
    const keep = homeBlock(page, "Keep these if you find them");
    await expect(keep.getByRole("link").filter({ visible: true })).toHaveCount(6);
    await keep.getByRole("button", { name: /^Show all/ }).tap();
    expect(await keep.getByRole("link").filter({ visible: true }).count()).toBeGreaterThan(12);
    await expectFits(page, "Home with the whole list");
  });

  test("a clashing swap, its undo and its refit work by touch, and everything fits", async ({
    page,
  }) => {
    const errors = captureConsoleErrors(page);
    await openM4A1With24Parts(page);
    // 24 cards, a warning and a price in the hundreds of thousands: all fit.
    await expectFits(page, "the build page");
    const panel = swapPanel(page);
    await expect(panel).toHaveCount(0);

    await cardButton(page, HANDGUARD).tap();
    await expect(panel).toBeFocused();
    await expect(page.getByRole("region", { name: "All parts" })).toHaveCount(0);
    await expectFits(page, "the swap panel");
    // What a thumb presses is 44 px or taller.
    for (const control of await panel.locator("button, input").all()) {
      const { height } = await box(control);
      const which = await control.evaluate((el) => el.outerHTML.slice(0, 80));
      expect(Math.round(height), which).toBeGreaterThanOrEqual(44);
    }

    await swapOption(page, MK10).getByRole("button", { name: /^Fit / }).tap();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toBeInViewport();
    await expectFits(page, "the question");
    await ask.getByRole("button", { name: "Fit it, set 11 aside" }).tap();

    // Back on the parts, at the one that changed.
    await expect(cardButton(page, HANDGUARD)).toBeFocused();
    await expect(cardButton(page, HANDGUARD)).toBeInViewport();
    await expectFitted(page, 14);
    await expectFits(page, "the tray");
    await page.getByRole("button", { name: "Refit LVOA-S" }).tap();
    await expectFitted(page, 24);
    await page.getByRole("button", { name: "Undo" }).tap();
    await expectFitted(page, 14);

    expect(errors, `Console errors on the Builder:\n${errors.join("\n")}`).toEqual([]);
  });

  test("two builds fit side by side, and so does picking one", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.getByRole("button", { name: "Compare", exact: true }).tap();
    const presets = page.getByRole("list", { name: "Presets" });
    await expect(presets).toBeVisible();
    await expectFits(page, "picking a build to compare");
    await presets.getByRole("button", { name: /^SOPMOD II/ }).tap();
    await expect(page.getByRole("region", { name: "Stats" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Parts that differ" })).toBeVisible();
    await expectFits(page, "the comparison");
    for (const control of await page.locator("main button, main a.h-11").all()) {
      expect(Math.round((await box(control)).height)).toBeGreaterThanOrEqual(44);
    }
  });

  test("Ammo opens a round under its row, and everything fits and can be pressed", async ({
    page,
  }) => {
    const errors = captureConsoleErrors(page);
    await openM4A1With24Parts(page);
    await page.getByRole("navigation").getByRole("link", { name: "Ammo" }).tap();
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    const details = page.getByRole("heading", { name: "Where to get it" });
    await expect(details).toHaveCount(0);
    await page.getByRole("button", { name: "Change armor" }).tap();
    await table.getByRole("row").filter({ hasText: "Needs Peacekeeper LL3" }).tap();
    const m855 = table.getByRole("button", { name: "M855", exact: true });
    await expect(m855).toHaveAttribute("aria-expanded", "true");
    await expect(details).toBeVisible();
    await expectFits(page, "Ammo with a round open");

    // What a thumb presses is 44 px or taller; for a round, that is its row.
    const pressed = page.locator("main button:visible, main select:visible, main input:visible");
    for (const control of await pressed.all()) {
      const { height, which } = await control.evaluate((el) => ({
        height: (el.closest('[role="rowheader"]')?.parentElement ?? el).getBoundingClientRect()
          .height,
        which: el.outerHTML.slice(0, 80),
      }));
      expect(Math.round(height), which).toBeGreaterThanOrEqual(44);
    }

    await m855.tap();
    await expect(details).toHaveCount(0);
    // A round named above opens its own row, and goes to it.
    await page.getByRole("button", { name: /^Best you can buy now FMJ/ }).tap();
    const fmj = table.getByRole("button", { name: "FMJ", exact: true });
    await expect(fmj).toBeFocused();
    await expect(fmj).toBeInViewport();
    await expect(details).toBeVisible();

    await page.getByRole("combobox", { name: "Caliber" }).selectOption("all");
    await expectFits(page, "Ammo with every caliber");
    const cutOff = await table
      .getByRole("rowheader")
      .evaluateAll((cells) =>
        cells.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent),
      );
    expect(cutOff, "names that run under the figures").toEqual([]);
    await page.getByRole("searchbox").fill("grizzly");
    await expectFits(page, "a search on Ammo");
    expect(errors, `Console errors on Ammo:\n${errors.join("\n")}`).toEqual([]);
  });

  test("Quests opens a quest under its row, keeps what is pressed in place, and fits", async ({
    page,
  }) => {
    const errors = captureConsoleErrors(page);
    await openQuests(page);
    await expectFits(page, "Quests");
    await expect(page.getByRole("complementary")).toHaveCount(0);

    // A thing to take brings its quest to the top, open.
    await page.getByRole("button", { name: /^Tarcone Director's office key/ }).tap();
    const farming = questRow(page, "Farming");
    await expect(farming).toBeFocused();
    await expect(farming).toHaveAttribute("aria-expanded", "true");
    await expect.poll(async () => Math.round((await box(farming)).y)).toBeLessThanOrEqual(2);
    await expectFits(page, "Quests with one open");

    // Another one opens without moving, though the one above it closes.
    const sweep = questRow(page, "Night Sweep");
    await sweep.scrollIntoViewIfNeeded();
    const before = (await box(sweep)).y;
    await sweep.tap();
    await expect(farming).toHaveAttribute("aria-expanded", "false");
    expect(Math.abs((await box(sweep)).y - before)).toBeLessThanOrEqual(2);

    // So does a ticked step, though the marker it needed leaves the list of things to take.
    await questRow(page, "Abandoned Cargo").tap();
    const mark = page.getByRole("checkbox", { name: /^Mark any of the special TerraGroup/ });
    const label = page.locator("label").filter({ has: mark });
    await label.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const at = (await box(label)).y;
    await label.tap();
    await expect(mark).toBeChecked();
    await expect(page.getByRole("button", { name: /^MS2000 Marker/ })).toHaveCount(0);
    expect(Math.abs((await box(label)).y - at)).toBeLessThanOrEqual(2);

    // What a thumb presses is 44 px or taller; for a step, that is its label.
    const pressed = page.locator(
      "main button:visible, main select:visible, main input:not([type=checkbox]):visible, main label:visible, main section a:visible, main footer a:visible",
    );
    for (const control of await pressed.all()) {
      const which = await control.evaluate((el) => el.outerHTML.slice(0, 80));
      expect(Math.round((await box(control)).height), which).toBeGreaterThanOrEqual(44);
    }

    // An iPhone zooms in on a box whose text is under 16 px.
    await expect(page.getByRole("searchbox")).toHaveCSS("font-size", "16px");

    await page.getByRole("button", { name: "Mark done" }).tap();
    await expect(whatChanged(page)).toBeInViewport({ ratio: 1 });
    await expect(whatChanged(page)).toBeFocused();
    await expectFits(page, "a message on Quests");
    await whatChanged(page).getByRole("button", { name: "Undo" }).tap();
    await expect(questRow(page, "Abandoned Cargo")).toBeInViewport();

    // A double tap finishes one quest, and doesn't open the one that takes its place.
    await expect(questRow(page, "Abandoned Cargo")).toHaveAttribute("aria-expanded", "true");
    const done = await box(page.getByRole("button", { name: "Mark done" }));
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(done.x + 20, done.y + 20);
    await expect(page.getByRole("button", { name: "Your quests 19" })).toBeVisible();
    await expect(page.locator("[id^=quest-][aria-expanded=true]")).toHaveCount(0);
    await whatChanged(page).getByRole("button", { name: "Undo" }).tap();

    // The maps with no button of their own are in a list.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("combobox", { name: "Map" }).selectOption("woods");
    await expect(page.getByRole("heading", { name: "Take to Woods" })).toBeInViewport();

    // What a search finds is right under the box.
    await page.getByRole("searchbox").fill("graphics card");
    await expect(questRow(page, "Farming")).toBeInViewport({ ratio: 1 });
    await expectFits(page, "a search on Quests");
    expect(await addedQuests(page)).toHaveLength(20);
    expect(errors, `Console errors on Quests:\n${errors.join("\n")}`).toEqual([]);
  });

  test("Hideout opens things in place, keeps what is pressed there, and fits", async ({ page }) => {
    const errors = captureConsoleErrors(page);
    await openHideout(page);
    await expect(page.getByText(/^Prices as of/)).toBeVisible();
    await expectFits(page, "Hideout");
    await expect(page.getByRole("complementary")).toHaveCount(0);
    /** What a thumb presses is 44 px or taller; for an item to tick, that is its label. */
    const expectPressable = async (where: string) => {
      const pressed = page.locator(
        "main button:visible, main select:visible, main input:not([type=checkbox]):visible, main label:visible, main section a:visible, main [role=region] a:visible",
      );
      for (const control of await pressed.all()) {
        const which = await control.evaluate((el) => el.outerHTML.slice(0, 120));
        expect(Math.round((await box(control)).height), `${where}: ${which}`).toBeGreaterThan(43);
      }
    };

    // Another row opens without moving, though the one above it closes.
    const lavatory = hideoutRow(page, "upgrade-lavatory-3");
    const vents = hideoutRow(page, "upgrade-vents-3");
    await lavatory.tap();
    await expect(lavatory).toHaveAttribute("aria-expanded", "true");
    // Away from the last tap, or the two are one double tap.
    await vents.evaluate((el) => el.scrollIntoView({ block: "end" }));
    const before = (await box(vents)).y;
    await vents.tap();
    await expect(lavatory).toHaveAttribute("aria-expanded", "false");
    expect(Math.abs((await box(vents)).y - before)).toBeLessThanOrEqual(2);
    await expectFits(page, "Hideout with an upgrade open");
    await expectPressable("an upgrade");

    // So does an item that is ticked, though it leaves what is above the list.
    const battery = page.locator("label").filter({ hasText: "Car battery" });
    await battery.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const at = (await box(battery)).y;
    await battery.tap();
    await expect(battery.getByRole("checkbox")).toBeChecked();
    await expect(tile(page, "Find in raid", "Car battery")).toHaveCount(0);
    expect(Math.abs((await box(battery)).y - at)).toBeLessThanOrEqual(2);

    // An iPhone zooms in on a box whose text is under 16 px.
    for (const field of [hideoutSearch(page), page.getByRole("textbox").first()]) {
      await expect(field).toHaveCSS("font-size", "16px");
    }

    // A level picked there says what it did, in view, with focus where it was.
    const two = page.getByRole("button", { name: "Vents level 0" });
    await two.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await two.tap();
    await expect(hideoutMessage(page)).toBeInViewport({ ratio: 1 });
    await expectFits(page, "a message on Hideout");
    await hideoutMessage(page).getByRole("button", { name: "Undo" }).tap();
    await expect(vents).toBeFocused();
    await expect(vents).toBeInViewport();

    // A double tap builds one level, and presses nothing of what takes its place.
    const rest = hideoutRow(page, "upgrade-rest-space-3");
    await rest.tap();
    const build = await box(page.getByRole("button", { name: "Mark level 3 built" }));
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(build.x + 20, build.y + 20);
    await expect(hideoutMessage(page)).toContainText("Rest Space is now level 3.");
    await hideoutMessage(page).getByRole("button", { name: "Undo" }).tap();
    await expect(rest).toBeFocused();

    // A station a link leads to that isn't on the way to the goal is above everything.
    await aimFor(page).selectOption("vents 3");
    await vents.tap();
    await page.getByRole("button", { name: "Generator 3" }).tap();
    const loose = page.getByRole("region", { name: "Chosen station" });
    await expect(loose).toBeFocused();
    await expect(loose).toBeInViewport();
    await expectFits(page, "a station off the way");
    await loose.getByRole("button", { name: "Close" }).tap();

    await hideoutView(page, "Crafts").tap();
    await hideoutList(page, "Crafts").locator("[id^=hideout-craft-]").nth(1).tap();
    await expect(page.getByRole("heading", { name: "What goes in" })).toBeVisible();
    await expectFits(page, "a craft");
    await expectPressable("a craft");
    await hideoutView(page, "Your levels").tap();
    await expect(page.getByRole("region", { name: "Your levels" })).toBeVisible();
    await expectFits(page, "your levels");
    await expectPressable("your levels");
    await hideoutSearch(page).fill("wires");
    await expect(
      hideoutList(page).getByRole("button", { name: /^Bundle of wires/ }),
    ).toBeInViewport({ ratio: 1 });
    await expectFits(page, "a search on Hideout");
    expect(errors, `Console errors on Hideout:\n${errors.join("\n")}`).toEqual([]);
  });

  test("Maps shows what is picked above its card, and everything fits and can be pressed", async ({
    page,
  }) => {
    const errors = captureConsoleErrors(page);
    await openMaps(page);
    await expectFits(page, "Maps");
    await mapTab(page, "Ways out").tap();
    await expectFits(page, "the ways out");
    await mapRow(page, /^ZB-1013/).tap();
    const frame = await box(mapFrame(page));
    const card = await box(mapsCard(page));
    expect(card.y).toBeGreaterThanOrEqual(frame.y + frame.height - 1);
    // The map stays in view over the list, with the way out and its switch on it.
    expect(frame.y).toBeGreaterThanOrEqual(0);
    const exit = mapMarks(page, "exit").and(page.locator('[aria-pressed="true"]'));
    for (const mark of [exit, mapMarks(page, "switch")]) {
      const { x, y } = await box(mark);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(PHONE_WIDTH);
      expect(y).toBeGreaterThan(frame.y);
      expect(y).toBeLessThan(frame.y + frame.height);
    }
    await expectFits(page, "a chosen way out");
    // All but the marks, which are as near each other as the places are.
    const controls = page
      .getByRole("main")
      .locator("button:not([data-mark]), select, label:has(input)");
    for (const control of await controls.all()) {
      if (!(await control.isVisible())) continue;
      const { width, height } = await box(control);
      const name = (await control.getAttribute("aria-label")) ?? (await control.textContent())!;
      expect(Math.round(Math.min(width, height)), name).toBeGreaterThan(43);
    }
    await mapTab(page, "Bosses").tap();
    await expectFits(page, "the bosses");
    await mapTab(page, "Take").tap();
    await expectFits(page, "what to take");
    expect(errors, `Console errors on Maps:\n${errors.join("\n")}`).toEqual([]);
  });

  test("one finger scrolls past the whole map, and moves one that is zoomed in", async ({
    page,
  }) => {
    await openMaps(page);
    const whole = await mapSize(page);
    await swipe(page, 0, -150);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
    await page.evaluate(() => window.scrollTo(0, 0));
    await cancelledSwipe(page);
    expect(await mapSize(page)).toEqual(whole);
    await mapButton(page, "Zoom in").tap();
    await mapButton(page, "Zoom in").tap();
    const before = await mapSize(page);
    await swipe(page, 0, -90);
    await expect.poll(async () => (await mapSize(page)).top).toBeLessThan(before.top - 40);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // A press counts that comes without a finger, as a screen reader's does.
    await page.waitForTimeout(100);
    await mapMarks(page, "exit")
      .first()
      .evaluate((mark: HTMLElement) => mark.click());
    await expect(mapsCard(page)).toBeVisible();
    await page.keyboard.press("Escape");
    // The first tap after a drag counts.
    await layer(page, "Bosses").tap();
    await expect(layer(page, "Bosses")).toHaveAttribute("aria-pressed", "false");
    await mapButton(page, "Make the map bigger").tap();
    await expect(page.getByRole("dialog", { name: "Map of Customs" })).toBeVisible();
    await expectFits(page, "the big map");
  });

  test("two fingers zoom the map", async ({ page }) => {
    await openMaps(page);
    const before = await mapSize(page);
    await swipe(page, 0, 0, 70);
    await expect.poll(async () => (await mapSize(page)).width).toBeGreaterThan(before.width * 1.5);
  });

  for (const width of [390, 768]) {
    test(`Undo on Quests scrolls only to a row off screen, and no further, at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await openQuests(page);
      const sweep = questRow(page, "Night Sweep");
      const undo = whatChanged(page).getByRole("button", { name: "Undo" });
      await sweep.tap();
      for (const act of ["Mark done", "Remove"]) {
        await sweep.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 300));
        const at = (await box(sweep)).y;
        await page.getByRole("button", { name: act }).tap();
        await undo.tap();
        await expect(sweep).toBeFocused();
        expect(Math.abs((await box(sweep)).y - at), act).toBeLessThanOrEqual(2);
      }

      await page.getByRole("button", { name: "Mark done" }).tap();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await undo.tap();
      await expect(sweep).toBeFocused();
      expect(Math.abs((await box(sweep)).y)).toBeLessThanOrEqual(2);
    });
  }

  test("the switch between the parts and the panel keeps the selected part", async ({ page }) => {
    await openM4A1With24Parts(page);
    await cardButton(page, "mod_magazine").tap();
    const view = page.getByRole("group", { name: "View" });
    await expect(view.getByRole("button", { name: "Swap, buy, quest" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await view.getByRole("button", { name: "All parts" }).tap();
    await expect(cardButton(page, "mod_magazine")).toBeFocused();
    await view.getByRole("button", { name: "Swap, buy, quest" }).tap();
    await expect(page.getByRole("heading", { level: 2, name: "Magazine" })).toBeVisible();
  });

  test("Auto build runs, takes other options in place, and fits", async ({ page }) => {
    const errors = captureConsoleErrors(page);
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    await expectFits(page, "Auto build");

    const options = autoPanel(page, "options");
    await expect(options).toBeHidden();
    await page.getByRole("button", { name: "Change" }).tap();
    await expect(options).toBeVisible();
    await options.getByRole("searchbox").fill("pmag");
    await expect(options.getByRole("button", { name: /^Keep PMAG/ }).first()).toBeVisible();
    await expectFits(page, "Auto build's options");
    // What a thumb presses is 44 px or taller, but for the chart's points: the plot takes those.
    for (const control of await page.locator("main button:visible, main input:visible").all()) {
      const point = await control.evaluate(
        (el) => el.closest('[role=group][aria-label^="Every build found"]') !== null,
      );
      if (point) continue;
      const which = await control.evaluate((el) => el.outerHTML.slice(0, 80));
      expect(Math.round((await box(control)).height), which).toBeGreaterThanOrEqual(44);
    }
    await options.getByRole("switch", { name: "Foregrip" }).tap();
    await page.getByRole("button", { name: "Done" }).tap();
    await expect(options).toBeHidden();
    await expectAutoBuilds(page);

    // The chart, then the picked build, then its parts.
    const tops = [];
    for (const name of ["builds", "result", "parts"] as const) {
      tops.push((await box(autoPanel(page, name))).y);
    }
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    await autoPick(page, "Lowest recoil").tap();
    await expectFits(page, "Auto build with another pick");
    await autoPanel(page, "result").getByRole("button", { name: "Use this build" }).tap();
    await expect(page.getByText(/^Your build is now the one you picked/)).toBeVisible();
    await expectFits(page, "the build it was used on");
    expect(errors, `Console errors on Auto build:\n${errors.join("\n")}`).toEqual([]);
  });

  test("the Buy list ticks and the Quest check reads at phone width", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.getByRole("button", { name: "Swap, buy, quest" }).tap();
    await page.getByRole("tab", { name: "Buy list" }).tap();
    await expectFits(page, "the Buy list");
    const row = page.getByRole("region", { name: "Flea market" }).locator("label").first();
    expect((await box(row)).height).toBeGreaterThanOrEqual(44);
    await row.tap();
    await expect(row.getByRole("checkbox")).toBeChecked();
    await page.getByRole("tab", { name: "Quest" }).tap();
    await expect(page.getByRole("status").getByText("This build passes")).toBeVisible();
    await expectFits(page, "the Quest check");
  });
});

test.describe("other narrow widths", () => {
  test.use({ playerProfile: "fresh" });

  // The header is at its widest with traders at different levels, and on a phone with no profile.
  const mixed = {
    ...LL2_PROFILE,
    level: 31,
    traders: { ...LL2_PROFILE.traders, prapor: 4, therapist: 1 },
  };
  for (const [width, profile] of [
    [320, null],
    [320, mixed],
    [360, null],
    [360, mixed],
    [390, mixed],
    [412, mixed],
    [640, null],
    [640, mixed],
    [768, null],
    [768, mixed],
  ] as const) {
    test(`the header, Ammo, Quests, Hideout and Maps fit ${width} px ${profile ? "with a" : "without a"} profile`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      if (profile) {
        await page.addInitScript(
          (stored) => localStorage.setItem("tg:player-profile", stored),
          JSON.stringify(profile),
        );
      }
      await page.goto("/ammo");
      await expect(page.getByRole("table")).toBeVisible();
      await expect(
        page
          .getByRole("banner")
          .getByRole("link", { name: profile ? /^Level 31/ : /^Set .*level/ }),
      ).toBeVisible();
      expect(await contentWidth(page)).toBeLessThanOrEqual(width);
      const pages = page.getByRole("navigation", { name: "Pages" });
      for (const link of await page.getByRole("banner").getByRole("link").all()) {
        const { width, height } = await box(link);
        expect(Math.round(Math.min(width, height)), (await link.textContent())!).toBeGreaterThan(
          43,
        );
      }
      await pages.getByRole("link", { name: "Quests" }).click();
      await expect(page.getByRole("button", { name: /^Could start/ })).toBeVisible();
      expect(await contentWidth(page)).toBeLessThanOrEqual(width);
      await pages.getByRole("link", { name: "Hideout" }).click();
      await expect(page.getByRole("region", { name: "Set what you have built" })).toBeVisible();
      expect(await contentWidth(page)).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: "Show my upgrades" }).click();
      await expect(hideoutList(page)).toBeVisible();
      await hideoutRow(page, "upgrade-security-1").click();
      expect(await contentWidth(page)).toBeLessThanOrEqual(width);
      await pages.getByRole("link", { name: "Maps" }).click();
      await expect(mapFrame(page)).toBeVisible();
      expect(await contentWidth(page)).toBeLessThanOrEqual(width);
    });
  }
});
