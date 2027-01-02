import type { Locator, Page } from "@playwright/test";
import type { PlayerProfile, QuestLog } from "@tarkov/data";
import type { MarkKind } from "../src/features/maps/marks.js";
import { LL2_PROFILE } from "../src/test/m4a1-24.js";
import { DESIGN_QUEST_LOG } from "../src/test/quest-player.js";
import { expect } from "./upstream.js";

export const mapLists = (page: Page) => page.getByRole("region", { name: "Lists" });
/** What the drawing is seen through. */
export const mapFrame = (page: Page) => page.locator("main [data-x-scroll]:has(> div > img)");
export const mapMarks = (page: Page, kind: MarkKind) => page.locator(`[data-mark="${kind}"]`);
export const mapsCard = (page: Page) => page.getByRole("group", { name: "Chosen on the map" });
export const mapTab = (page: Page, name: string) =>
  mapLists(page)
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: new RegExp(`^${name}`) });
/** A row of the list shown. */
export const mapRow = (page: Page, name: string | RegExp) =>
  mapLists(page).getByRole("button", { name });
export const mapTick = (page: Page, name: RegExp) => mapLists(page).getByRole("checkbox", { name });
export const layer = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Show on the map" })
    .getByRole("button", { name: new RegExp(`^${name}`) });
export const mapButton = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
export const pickMap = (page: Page, name: string) =>
  page
    .getByRole("main")
    .getByRole("button", { name: new RegExp(`^${name}( \\d+( quests?)?)?$`) })
    .click();

/** Open the page as the design's player, or as one on a first visit with `null`. */
export async function openMaps(
  page: Page,
  log: QuestLog | null = DESIGN_QUEST_LOG,
  profile: PlayerProfile | null = LL2_PROFILE,
): Promise<void> {
  await page.addInitScript(
    (entries) => {
      // Once: a reload keeps what the page itself has saved since.
      if (window.sessionStorage.getItem("seeded") !== null) return;
      window.sessionStorage.setItem("seeded", "yes");
      for (const [key, value] of entries) {
        if (value !== "null") window.localStorage.setItem(key!, value!);
      }
    },
    [
      ["tg:quest-log", JSON.stringify(log)],
      ["tg:player-profile", JSON.stringify(profile)],
    ],
  );
  await page.goto("/maps", { waitUntil: "networkidle" });
  await expect(mapFrame(page)).toBeVisible();
}

/** Where the drawing is in its frame, and how large. */
export const mapSize = (page: Page) =>
  mapFrame(page)
    .locator("img")
    .first()
    .evaluate((img) => {
      const { left, top, width } = img.getBoundingClientRect();
      const frame = img.closest("[data-x-scroll]")!.getBoundingClientRect();
      return { left: left - frame.left, top: top - frame.top, width };
    });

/** The maps that have a drawing. */
export const DRAWN = [
  "customs",
  "factory",
  "ground-zero",
  "interchange",
  "lighthouse",
  "reserve",
  "shoreline",
  "streets-of-tarkov",
  "terminal",
  "woods",
];

/** Open a map as it was left, with more layers on than at first. */
export async function openDrawn(
  page: Page,
  map: string,
  kept: { side?: "pmc" | "scav"; layers?: { locks?: boolean; stashes?: boolean } } = {},
): Promise<void> {
  await page.evaluate(
    (choices) => window.localStorage.setItem("tg:maps", JSON.stringify(choices)),
    { map, ...kept },
  );
  await page.reload({ waitUntil: "networkidle" });
  await expect(mapFrame(page)).toBeVisible();
}

/**
 * Presses the middle of every mark that can be seen on the whole map, and says which of them
 * didn't answer: by being chosen, or by coming apart.
 */
export const pressEveryMark = (page: Page) =>
  mapFrame(page).evaluate(async (frame) => {
    const wrong: string[] = [];
    let pressed = 0;
    const settle = () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const whole = document.querySelector<HTMLElement>('[aria-label="Show the whole map"]')!;
    const width = () => frame.querySelector("img")!.getBoundingClientRect().width;
    const all = () => [...frame.querySelectorAll<HTMLElement>("button[data-mark]")];
    const names = all().map((mark) => mark.title);
    for (const [i, name] of names.entries()) {
      const mark = all()[i]!;
      const box = mark.getBoundingClientRect();
      const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
      const edge = frame.getBoundingClientRect();
      const isIn =
        at.clientX > edge.left &&
        at.clientX < edge.right &&
        at.clientY > edge.top &&
        at.clientY < edge.bottom;
      // What is drawn there, past the larger areas to press around marks.
      const top = document
        .elementsFromPoint(at.clientX, at.clientY)
        .find((el) => !el.matches("button[data-mark]"));
      if (!isIn || !mark.contains(top ?? null)) continue;
      pressed += 1;
      const before = width();
      const target = document.elementFromPoint(at.clientX, at.clientY)!;
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, ...at }));
      await settle();
      // Shown nearer, two bosses drawn as one come apart.
      const isChosen = all().some(
        (one) => name.includes(one.title) && one.getAttribute("aria-pressed") === "true",
      );
      const cameApart = width() !== before && /^Places /.test(name);
      if (!isChosen && !cameApart) wrong.push(name);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await settle();
      whole.click();
      await settle();
    }
    return { pressed, wrong };
  });

/** Pairs of a label and a mark or other label that it is over. Chosen ones may be. */
export const labelsOver = (page: Page) =>
  mapFrame(page).evaluate((frame) => {
    const labels = [...frame.querySelectorAll<HTMLElement>("[data-mark-label]")];
    const marks = [...frame.querySelectorAll<HTMLElement>('[data-mark]:not([data-mark="stash"])')];
    const over: string[] = [];
    for (const [i, label] of labels.entries()) {
      const a = label.getBoundingClientRect();
      for (const other of [...labels.slice(i + 1), ...marks]) {
        const b = other.getBoundingClientRect();
        const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (wide > 1 && high > 1)
          over.push(`${label.textContent} / ${other.title || other.textContent}`);
      }
    }
    return { count: labels.length, over };
  });

/** Which of some marks can be seen: in the frame, with neither the card nor the controls over them. */
export const inTheClear = (marks: Locator) =>
  marks.evaluateAll((all) =>
    all.map((mark) => {
      const { x, y, width, height } = mark.getBoundingClientRect();
      const at = document.elementFromPoint(x + width / 2, y + height / 2);
      return (at?.closest("[data-x-scroll]") ?? null) !== null && !at?.closest("[data-over-map]");
    }),
  );

interface Touch {
  x: number;
  y: number;
  id: number;
}

/** A finger that the browser takes over to scroll the page, after the map has seen it move. */
export async function cancelledSwipe(page: Page): Promise<void> {
  await mapFrame(page).evaluate((frame) => {
    const { left, top } = frame.getBoundingClientRect();
    const send = (type: string, x: number, y: number) =>
      frame.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          pointerType: "touch",
          bubbles: true,
          buttons: 1,
          clientX: left + x,
          clientY: top + y,
        }),
      );
    // There is no such finger to take hold of.
    frame.setPointerCapture = () => undefined;
    send("pointerdown", 180, 180);
    for (const moved of [6, 14, 22]) send("pointermove", 180 - moved, 180 - moved);
    send("pointercancel", 158, 158);
  });
}

/** A finger on the map that moves by some pixels, or two that each move `apart` from the other. */
export async function swipe(page: Page, x: number, y: number, apart = 0): Promise<void> {
  const client = await page.context().newCDPSession(page);
  const frame = (await mapFrame(page).boundingBox())!;
  const from = { x: frame.x + 180, y: frame.y + 180 };
  const points = (part: number): Touch[] =>
    apart === 0
      ? [{ x: from.x + x * part, y: from.y + y * part, id: 0 }]
      : [-1, 1].map((side, id) => ({
          x: from.x + side * (20 + apart * part),
          y: from.y,
          id,
        }));
  const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Touch[]) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", points(0));
  for (let i = 1; i <= 8; i++) await send("touchMove", points(i / 8));
  // Still before it lifts: a browser takes a tap right after a fast swipe as stopping it.
  await page.waitForTimeout(150);
  await send("touchEnd", []);
}
