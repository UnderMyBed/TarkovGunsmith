import { beforeAll, describe, expect, it } from "vitest";
import type { Quest, QuestProgress } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { capturedQuestData } from "../../test/captured-data.js";
import { questBook, type QuestBook } from "./book.js";
import { finishQuest, undoChange } from "./changes.js";
import { questDetails } from "./details.js";
import { questGroups, type QuestBoard } from "./list.js";
import { chosenMap, questMaps } from "./maps.js";
import { keepTiles, takeTiles, type QuestTile } from "./raid.js";
import { questRow } from "./row.js";
import { setStepCount } from "./steps.js";
import { named, progressOf } from "./testing.js";
import { questView, type QuestView } from "./view.js";

/** A level 26 player with every trader at 2, twenty quests, and some of their steps done. */
const QUESTS = [
  "The Extortionist",
  "Chemical - Part 1",
  "Abandoned Cargo",
  "Pharmacist",
  "Farming",
  "Provide Viewership",
  "Shooter Born in Heaven",
  "Peacekeeping Mission",
  "Night Sweep",
  "Pyramid Scheme",
  "Pets Won't Need It",
  "House Arrest",
  "Reserve Expert",
  "Disease History",
  "Hot Wheels",
  "Courtesy Visit",
  "Big Sale",
  "Semiconductor Crisis",
  "Special Equipment",
  "Gunsmith - MP-133",
];
const TICKED: [quest: string, step: number, count: number][] = [
  ["Chemical - Part 1", 0, 1],
  ["Abandoned Cargo", 1, 1],
  ["Abandoned Cargo", 2, 1],
  ["Shooter Born in Heaven", 0, 2],
  ["Peacekeeping Mission", 1, 7],
  ["Provide Viewership", 0, 1],
  ["Provide Viewership", 1, 1],
  ["Pyramid Scheme", 1, 1],
  ["Pyramid Scheme", 2, 1],
  ["Pyramid Scheme", 3, 1],
  ["Reserve Expert", 0, 1],
  ["Semiconductor Crisis", 1, 3],
  ["Night Sweep", 1, 2],
];

let book: QuestBook;
let progress: QuestProgress;
let view: QuestView;
const gate = { ...profileAt(2), level: 26 };
const see = (next: QuestProgress) => questView({ book, progress: next, gate });
const quest = (name: string): Quest => named(book, name);

beforeAll(async () => {
  book = questBook(await capturedQuestData());
  progress = progressOf({ active: QUESTS.map((name) => quest(name).slug) });
  for (const [name, step, count] of TICKED) {
    progress = setStepCount(progress, quest(name).steps[step]!, count);
  }
  view = see(progress);
});

const board = (map: string | null): QuestBoard => ({
  tab: "yours",
  query: "",
  trader: null,
  map,
  hold: null,
});
const tiles = (list: readonly QuestTile[]) => list.map((t) => `${t.name}${t.countText}`);

describe("the whole answer for a player on Customs", () => {
  it("starts on the map with most to do", () => {
    expect(chosenMap(questMaps(view), null)).toBe("customs");
    expect(questMaps(view).map((map) => `${map.shortName} ${map.count}`)).toEqual([
      "Customs 8",
      "Reserve 5",
      "Streets 5",
      "Shoreline 4",
      "Ground Zero 3",
      "Interchange 3",
      "Woods 3",
      "Lighthouse 2",
      "Factory 1",
    ]);
  });

  it("says what to work on, where, and what comes next", () => {
    const lines = questGroups(view, board("customs")).map((group) => [
      `${group.title} ${group.count}`,
      ...group.quests.map((q) => {
        const row = questRow(view, q, board("customs"));
        return `${row.name}: ${row.line} [${[row.side, row.maps].filter(Boolean).join(", ")}]`;
      }),
    ]);
    expect(lines).toMatchInlineSnapshot(`
      [
        [
          "On Customs 8",
          "The Extortionist: Locate and obtain the hidden valuable cargo [0 of 2]",
          "Abandoned Cargo: Mark any of the special TerraGroup cargo boxes with an MS2000 Marker [0 of 1]",
          "Pharmacist: Locate and obtain the suitcase with the device [0 of 2]",
          "Farming: Obtain the package of graphics cards, and 1 more here [0 of 3]",
          "Provide Viewership: Install the third WI-FI Camera inside the industrial plant, and 2 more here [2 of 5]",
          "Shooter Born in Heaven: Eliminate PMC operatives with a bolt-action rifle headshot on Customs or Lighthouse (2 of 5) [0 of 4]",
          "Peacekeeping Mission: Eliminate Scavs while using UNTAR helmet and armor, and 5.56x45 UN weapons on Customs or Lighthouse (7 of 12) [0 of 4]",
          "Night Sweep: Locate and neutralize the hooded men, at night only (2 of 5) [0 of 2]",
        ],
        [
          "On any map 3",
          "Chemical - Part 1: Hand in Dorm room 220 key, and 1 more [1 of 3]",
          "Semiconductor Crisis: Find Graphics card, and 1 more [0 of 2]",
          "Special Equipment: Find 5 VPX Flash Storage Module, and 4 more [0 of 5]",
        ],
        [
          "No raid needed 1",
          "Gunsmith - MP-133: Modify an MP-133 to comply with the given specifications [0 of 1]",
        ],
        [
          "On other maps 8",
          "Pyramid Scheme: Mark any ATM on Klimov Street with an MS2000 Marker [0 of 1, Streets]",
          "Pets Won't Need It: Locate and scout the vet clinic, and 5 more [0 of 6, Streets]",
          "House Arrest: Locate where the missing group was held captive, and 2 more [0 of 3, Streets]",
          "Reserve Expert: Check the duty room in the eastern barracks (Black Pawn), and 4 more [1 of 6, Reserve]",
          "Disease History: Obtain Medical record #1, and 3 more [0 of 4, Reserve]",
          "Hot Wheels: Locate and mark the spare BTR wheels with an MS2000 Marker [0 of 1, Reserve]",
          "Courtesy Visit: Locate the chairman's house in the abandoned village, and 3 more [0 of 4, Shoreline]",
          "Big Sale: Locate the AVOKADO store, and 4 more [0 of 5, Interchange]",
        ],
      ]
    `);
  });

  it("says what to take, and what to keep", () => {
    expect(tiles(takeTiles(view, "customs"))).toMatchInlineSnapshot(`
      [
        "Unknown key",
        "Dorm room 114 key",
        "Tarcone Director's office key",
        "Bolt-action rifle",
        "UNTAR helmet and armor, and 5.56x45 UN weapons",
        "MS2000 Marker",
        "WI-FI Camera×2",
      ]
    `);
    expect(tiles(keepTiles(view))).toMatchInlineSnapshot(`
      [
        "Medicine items×5",
        "Gear found in the rooms×3",
        "Graphics card",
        "CPU fan×5",
        "VPX Flash Storage Module×5",
        "UHF RFID Reader×5",
        "Virtex programmable processor×5",
        "Military COFDM Wireless Signal Transmitter×5",
        "Military flash drive×4",
      ]
    `);
  });
});

it("works for every captured quest at once, and for all of them done", () => {
  const all = book.data.quests.map((q) => q.slug);
  const busy = see(progressOf({ active: all }));
  expect(busy.yours).toHaveLength(all.length);
  const listed = questGroups(busy, board("customs")).flatMap((group) => group.quests);
  expect(new Set(listed).size).toBe(all.length);
  const finished = Array.from({ length: 1200 }, (_, i) => `gone-${i}`).concat(all);
  const rest = see(progressOf({ done: finished }));
  expect([questMaps(rest), takeTiles(rest, null), keepTiles(rest)]).toEqual([[], [], []]);
  expect(questGroups(rest, { ...board(null), tab: "done" })[0]?.count).toBe(all.length);
});

it("takes a finished quest off the map, and brings it back with the steps ticked since", () => {
  const input = { book, progress, gate };
  const change = finishQuest(input, quest("The Extortionist"));
  expect(questMaps(see(change.progress))[0]?.count).toBe(7);
  const ticked = setStepCount(change.progress, quest("Farming").steps[0]!, 1);
  const back = undoChange(ticked, change.undo);
  expect(back.active).toEqual(progress.active);
  expect(questDetails(see(back), quest("Farming"), null).steps[0]?.isDone).toBe(true);
});
