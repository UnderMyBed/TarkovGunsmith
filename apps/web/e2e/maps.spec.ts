import type { Page } from "@playwright/test";
import {
  DRAWN,
  inTheClear,
  labelsOver,
  layer,
  mapButton,
  mapFrame,
  mapLists,
  mapMarks,
  mapRow,
  mapSize,
  mapTab,
  mapTick,
  mapsCard,
  openDrawn,
  openMaps,
  pickMap,
  pressEveryMark,
} from "./maps-helpers.js";
import { questRow } from "./quest-helpers.js";
import { test, expect } from "./upstream.js";

/** The Maps page on a wide screen: what it shows, and how the map is moved and zoomed. */

test.use({ playerProfile: "fresh", viewport: { width: 1440, height: 960 } });

const CARGO = /The Extortionist: Locate and obtain the hidden valuable cargo/;
const heading = (page: Page) => page.getByRole("heading", { level: 2 });
const otherMaps = (page: Page) =>
  page.getByRole("combobox", { name: "Another map" }).filter({ visible: true });
const scrolled = (page: Page) => page.evaluate(() => window.scrollY);
const chosen = (page: Page, kind: "quest" | "exit" | "boss") =>
  mapMarks(page, kind).and(page.locator('[aria-pressed="true"]'));
/** Numbers on the map, in order. */
const numbers = async (page: Page) =>
  (await mapMarks(page, "quest").allTextContents()).sort((a, b) => parseInt(a) - parseInt(b));

test("opens on the map with most to do, and the drawing loads", async ({ page }) => {
  await openMaps(page);
  await expect(heading(page)).toHaveText("Customs");
  await expect(mapTab(page, "Quests")).toHaveAttribute("aria-pressed", "true");
  expect(
    await mapFrame(page)
      .locator("img")
      .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
  ).toBe(true);
  await expect(mapRow(page, CARGO)).toContainText("Needs “Unknown key”");
});

// `/maps/` is also the folder the drawings are served from.
for (const path of ["/maps", "/maps/"]) {
  test(`${path} loads from its own address`, async ({ page }) => {
    await page.goto(path);
    await expect(heading(page)).toHaveText("Ground Zero");
  });
}

test("a tick shows on Quests, and is still there after a reload", async ({ page }) => {
  const WAREHOUSE = /Farming: Locate the warehouse of seized goods/;
  await openMaps(page);
  const before = await numbers(page);
  await mapTick(page, WAREHOUSE).check({ force: true });
  expect(await numbers(page)).not.toEqual(before);
  await page
    .getByRole("navigation", { name: "Pages" })
    .getByRole("link", { name: "Quests" })
    .click();
  await questRow(page, "Farming").click();
  await expect(page.getByRole("checkbox", { name: /warehouse of seized goods/ })).toBeChecked();
  await page.goto("/maps");
  await page.reload();
  // Done before this visit, so it has no number any more.
  await expect(mapTick(page, WAREHOUSE)).toBeChecked();
  await expect(mapRow(page, WAREHOUSE)).toHaveCount(0);
  await mapTick(page, WAREHOUSE).uncheck({ force: true });
  await expect(mapRow(page, WAREHOUSE)).toContainText(/^\d/);
});

test("a step picked from the list shows with its layer off, every place in the clear", async ({
  page,
}) => {
  await openMaps(page);
  await layer(page, "Your quests").click();
  await expect(mapMarks(page, "quest")).toHaveCount(0);
  await mapRow(page, CARGO).click();
  await expect(chosen(page, "quest")).toHaveCount(1);
  await mapRow(page, /special TerraGroup/).click();
  expect(await chosen(page, "quest").count()).toBeGreaterThan(2);
  expect(await inTheClear(chosen(page, "quest"))).not.toContain(false);
  await page.keyboard.press("Escape");
  await expect(mapsCard(page)).toHaveCount(0);
  await expect(mapMarks(page, "quest")).toHaveCount(0);
});

test("places drawn as one come apart when pressed", async ({ page }) => {
  await openMaps(page);
  const { width } = await mapSize(page);
  await page.getByRole("button", { name: /^Places 13/ }).click();
  await expect.poll(async () => (await mapSize(page)).width).toBeGreaterThan(width * 2);
  await expect(page.getByRole("button", { name: /^Place 13\./ })).toBeVisible();
});

test("the ways out go by the mode and the side", async ({ page }) => {
  await openMaps(page);
  await mapTab(page, "Ways out").click();
  const coop = mapRow(page, /^Boiler Room Basement/);
  await expect(coop).toContainText("A PMC and a player Scav leave together");
  await mapButton(page, "Season").click();
  await expect(coop).toHaveCount(0);
  await expect(mapLists(page)).toContainText("Co-op ways out are closed this season");
  await mapButton(page, "PvP").click();
  await expect(mapRow(page, /^Dorms V-Ex/)).toContainText("20,000 roubles");
  await mapButton(page, "Scav").click();
  await expect(mapRow(page, /^Dorms V-Ex/)).toHaveCount(0);
});

test("D-2 shows with both its switches, in the clear and named", async ({ page }) => {
  await openMaps(page);
  await pickMap(page, "Reserve");
  await mapTab(page, "Ways out").click();
  await mapRow(page, /^D-2/).click();
  await expect(mapMarks(page, "switch")).toHaveCount(2);
  for (const marks of [mapMarks(page, "switch"), chosen(page, "exit")]) {
    expect(await inTheClear(marks)).not.toContain(false);
  }
  for (const label of ["1. Power lever", "2. Button", "D-2, switch"]) {
    await expect(mapFrame(page).getByText(label, { exact: true })).toBeVisible();
  }
});

test("a boss shows at every place, from the list and from the map, until the mode changes", async ({
  page,
}) => {
  await openMaps(page);
  await mapTab(page, "Bosses").click();
  await mapRow(page, /^Reshala/).click();
  await expect(chosen(page, "boss")).toHaveCount(3);
  expect(await inTheClear(chosen(page, "boss"))).not.toContain(false);
  await expect(mapsCard(page)).toContainText("60% to be in your raid");
  await mapsCard(page).getByRole("button", { name: "Close" }).click();
  await mapMarks(page, "boss").last().click();
  await expect(chosen(page, "boss")).toHaveCount(3);
  await mapButton(page, "PvE").click();
  await expect(mapsCard(page)).toHaveCount(0);
});

test("Factory has night's bosses at night, and no other map has a time of day", async ({
  page,
}) => {
  await openMaps(page);
  await expect(mapButton(page, "Night")).toHaveCount(0);
  await pickMap(page, "Factory");
  await mapTab(page, "Bosses").click();
  await expect(mapLists(page)).not.toContainText("Cultist Priest");
  await mapButton(page, "Night").click();
  await expect(mapLists(page)).toContainText("Cultist Priest");
});

test("a floor dims what is on the others", async ({ page }) => {
  await openMaps(page);
  await pickMap(page, "Reserve");
  await mapButton(page, "Bunkers").click();
  await expect(mapFrame(page).locator("img")).toHaveCount(2);
  const train = mapFrame(page).getByRole("button", { name: /Armored Train/ });
  await expect(train).toHaveCSS("opacity", "0.4");
  await mapButton(page, "All floors").click();
  await expect(train).toHaveCSS("opacity", "1");
});

test("the wheel scrolls the page until the map is pressed, and dragging moves it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await openMaps(page);
  const frame = (await mapFrame(page).boundingBox())!;
  // Low in the middle of Customs, where there is no mark.
  const at = { x: frame.x + 400, y: frame.y + 380 };
  await page.mouse.move(at.x, at.y);
  const whole = await mapSize(page);
  await page.mouse.wheel(0, 60);
  await expect.poll(() => scrolled(page)).toBe(60);
  expect((await mapSize(page)).width).toBe(whole.width);
  await page.mouse.wheel(0, -60);
  await expect.poll(() => scrolled(page)).toBe(0);

  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -500);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await mapSize(page)).width).toBeGreaterThan(whole.width * 1.5);

  const before = await mapSize(page);
  await page.mouse.down();
  await page.mouse.move(at.x - 90, at.y - 20, { steps: 5 });
  await page.mouse.up();
  const after = await mapSize(page);
  expect(after.left).toBeCloseTo(before.left - 90, 0);
  expect(after.top).toBeCloseTo(before.top - 20, 0);

  // It was pressed, so now the wheel zooms, and the page stays.
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await mapSize(page)).width).toBeGreaterThan(after.width * 1.2);
  expect(await scrolled(page)).toBe(0);
  await mapButton(page, "Show the whole map").click();
  expect((await mapSize(page)).width).toBeCloseTo(whole.width, 0);
});

test("a drag that begins on a mark presses nothing, and the next press counts", async ({
  page,
}) => {
  await openMaps(page);
  await mapButton(page, "Zoom in").click();
  await mapButton(page, "Zoom in").click();
  const mark = page.getByRole("button", { name: /^Place 4\./ });
  const { x, y } = (await mark.boundingBox())!;
  await page.mouse.move(x + 10, y + 10);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(mapsCard(page)).toHaveCount(0);
  await mark.click();
  await expect(mapsCard(page)).toBeVisible();
});

test("a mouse let go outside the map has let go of it", async ({ page }) => {
  await openMaps(page);
  await mapButton(page, "Zoom in").click();
  const before = await mapSize(page);
  const frame = (await mapFrame(page).boundingBox())!;
  // So near the edge that no move over the map comes before it is left.
  await page.mouse.move(frame.x + 400, frame.y + frame.height - 2);
  await page.mouse.down();
  await page.mouse.move(frame.x + 400, frame.y + frame.height + 60);
  await page.mouse.up();
  await page.mouse.move(frame.x + 420, frame.y + 300, { steps: 4 });
  await page.mouse.move(frame.x + 520, frame.y + 250, { steps: 4 });
  const layerMoved = await mapSize(page);
  expect(layerMoved).toEqual(before);
});

test("the wheel while the map is held zooms, and a drag goes on from there", async ({ page }) => {
  await openMaps(page);
  const frame = (await mapFrame(page).boundingBox())!;
  const at = { x: frame.x + 400, y: frame.y + 380 };
  const whole = await mapSize(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.wheel(0, -500);
  await expect.poll(async () => (await mapSize(page)).width).toBeGreaterThan(whole.width * 1.5);
  const zoomed = await mapSize(page);
  await page.mouse.move(at.x - 80, at.y, { steps: 8 });
  await page.mouse.up();
  const after = await mapSize(page);
  expect(after.width).toBeCloseTo(zoomed.width, 0);
  expect(after.left).toBeLessThan(zoomed.left - 50);
});

for (const width of [1440, 390]) {
  test(`pressing a mark's middle chooses that mark, on every map at ${width} px`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await openMaps(page);
    for (const map of DRAWN) {
      for (const side of ["pmc", "scav"] as const) {
        await openDrawn(page, map, { side });
        const { pressed, wrong } = await pressEveryMark(page);
        expect(wrong, `${map}, ${side}`).toEqual([]);
        expect(pressed, `${map}, ${side}`).toBeGreaterThan(2);
      }
    }
  });

  test(`no label is over a mark or another label, on every map at ${width} px`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await openMaps(page);
    for (const map of DRAWN) {
      await openDrawn(page, map, { layers: { locks: true, stashes: true } });
      const first = await labelsOver(page);
      expect(first.over, map).toEqual([]);
      expect(first.count, map).toBeGreaterThan(0);
      // Nearer, the doors have names too.
      for (let i = 0; i < 3; i++) await mapButton(page, "Zoom in").click();
      expect((await labelsOver(page)).over, `${map}, zoomed in`).toEqual([]);
    }
  });
}

for (const width of [1440, 1366, 1280]) {
  test(`the maps to pick from are one row at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openMaps(page);
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    const list = (await otherMaps(page).boundingBox())!;
    expect(list.y).toBeLessThan(title.y + title.height);
  });
}

for (const width of [768, 390]) {
  test(`going back up the list, focus is never behind the map at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openMaps(page);
    const last = mapLists(page).getByRole("button").last();
    await last.focus();
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Shift+Tab");
      const hidden = await mapLists(page).evaluate((lists) => {
        const at = document.activeElement;
        if (at === null || !lists.contains(at)) return null;
        // A tick is drawn by its label.
        const el = at.closest("label") ?? at;
        const { left, top, width, height } = el.getBoundingClientRect();
        const over = document.elementFromPoint(left + width / 2, top + Math.min(4, height / 2));
        return !(over !== null && (el.contains(over) || over.contains(el)));
      });
      if (hidden === null) break;
      expect(hidden, `stop ${i}`).toBe(false);
      seen += 1;
    }
    expect(seen).toBeGreaterThan(10);
  });
}

test("places above each other open as one card, each step with its number and floor", async ({
  page,
}) => {
  await openMaps(page);
  await pickMap(page, "Reserve");
  await page.getByRole("button", { name: /^Places 3, 4/ }).click();
  await expect(mapsCard(page).getByRole("checkbox")).toHaveCount(2);
  await expect(mapsCard(page)).toContainText("3");
  await expect(mapsCard(page)).toContainText("4");
  await expect(mapsCard(page)).toContainText(/floor|Bunkers/);
});

test("a drawing that doesn't load says so, and the lists still work", async ({ page }) => {
  await page.route("**/maps/customs-*.webp", (route) =>
    route.fulfill({ status: 200, contentType: "image/webp", body: "" }),
  );
  await openMaps(page);
  await expect(page.getByText("The drawing didn’t load.")).toBeVisible();
  await mapRow(page, CARGO).click();
  await expect(mapsCard(page)).toBeVisible();
});

test("the big map keeps focus, and Escape closes the card, then the map", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await openMaps(page);
  await page.evaluate(() => window.scrollTo(0, 40));
  await mapButton(page, "Make the map bigger").focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Map of Customs" });
  await expect(dialog).toBeVisible();
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 1440, height: 700 });
  await expect(mapButton(page, "Close the big map")).toBeFocused();

  // Every mark can be reached, and nothing outside.
  const reached = new Set<string>();
  const stops = await dialog.locator('button:not([tabindex="-1"])').count();
  for (let i = 0; i < stops + 2; i++) {
    await page.keyboard.press("Tab");
    const name = await dialog.evaluate((el) => {
      const { activeElement } = document;
      if (activeElement === null || !el.contains(activeElement)) return null;
      return activeElement.getAttribute("aria-label") ?? "";
    });
    expect(name).not.toBeNull();
    reached.add(name!);
  }
  expect([...reached].some((name) => name.startsWith("Way out: ZB-1013"))).toBe(true);

  await dialog.getByRole("button", { name: /^Place 1\./ }).focus();
  await page.keyboard.press("Enter");
  await expect(mapsCard(page)).toContainText("The Extortionist");
  await page.keyboard.press("Escape");
  await expect(mapsCard(page)).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(mapButton(page, "Make the map bigger")).toBeFocused();
  expect(await scrolled(page)).toBe(40);
});

test("a map without a drawing has its lists", async ({ page }) => {
  await openMaps(page);
  await otherMaps(page).selectOption({ label: "The Labyrinth" });
  await expect(page.getByText("There is no drawing of The Labyrinth")).toBeVisible();
  await expect(mapFrame(page)).toHaveCount(0);
  await expect(mapLists(page)).toContainText("Ariadne");
  const bosses = (await page.getByRole("region", { name: "Bosses" }).boundingBox())!;
  expect(bosses.y).toBeCloseTo((await mapLists(page).boundingBox())!.y, 0);
});

test("a first visit has the ways out of Ground Zero, and where to add quests", async ({ page }) => {
  await openMaps(page, null, null);
  await expect(heading(page)).toHaveText("Ground Zero");
  await expect(mapTab(page, "Ways out")).toHaveAttribute("aria-pressed", "true");
  await expect(layer(page, "Your quests")).toHaveCount(0);
  await mapTab(page, "Quests").click();
  await mapLists(page).getByRole("link", { name: "Add your quests" }).click();
  await expect(page).toHaveURL(/\/quests$/);
});

test("the map, mode, side and layers are as they were left", async ({ page }) => {
  await openMaps(page);
  await pickMap(page, "Woods");
  await mapButton(page, "PvE").click();
  await layer(page, "Hidden stashes").click();
  await mapTab(page, "Ways out").click();
  await mapButton(page, "Scav").click();
  await page.reload();
  await expect(heading(page)).toHaveText("Woods");
  await expect(mapButton(page, "PvE")).toHaveAttribute("aria-pressed", "true");
  await expect(layer(page, "Hidden stashes")).toHaveAttribute("aria-pressed", "true");
  await expect(mapMarks(page, "stash").first()).toBeVisible();
  await mapTab(page, "Ways out").click();
  await expect(mapButton(page, "Scav")).toHaveAttribute("aria-pressed", "true");
});

for (const width of [320, 768, 1100, 1920]) {
  test(`the maps fit ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openMaps(page);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await fits()).toBe(width);
    const labels = await otherMaps(page).locator("option").allTextContents();
    for (const label of labels.slice(1)) {
      await otherMaps(page).selectOption({ label });
      expect(await fits(), label).toBe(width);
    }
  });
}
