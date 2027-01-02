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
