import { beforeAll, describe, expect, it } from "vitest";
import type { MapData, QuestData } from "@tarkov/data";
import { capturedMapData, capturedQuestData } from "../../test/captured-data.js";
import { DESIGN_QUEST_LOG } from "../../test/quest-player.js";
import { questBook } from "../quests/book.js";
import { questMaps } from "../quests/maps.js";
import { at, makeQuest, makeStep } from "../quests/testing.js";
import { questView, type QuestView } from "../quests/view.js";
import { makeMap, placesOf, spot, viewOf } from "../maps/testing.js";
import { looseRows, looseText, raidPlan, whyText } from "./raid-view.js";

let maps: MapData;
let quests: QuestData;
beforeAll(async () => {
  [maps, quests] = await Promise.all([capturedMapData(), capturedQuestData()]);
});
const player = (active = DESIGN_QUEST_LOG.active, progress = DESIGN_QUEST_LOG.progress) =>
  questView(at(questBook(quests), { active, progress }));
const shown = (view: QuestView, slug: string) =>
  raidPlan(view, maps, slug).rows.map(({ number, quest, side }) => [number, quest.name, side]);

describe("raidPlan", () => {
  it("numbers the quests with a place to go, and counts what is left", () => {
    expect(shown(player(), "customs")).toEqual([
      [1, "The Extortionist", ""],
      [2, "Abandoned Cargo", ""],
      [3, "Pharmacist", ""],
      [4, "Farming", "2 steps"],
      [5, "Provide Viewership", "3 steps"],
      [null, "Shooter Born in Heaven", "2/5"],
      [null, "Peacekeeping Mission", "7/12"],
      [null, "Night Sweep", "2/5"],
    ]);
  });

  it("says the first step left, without the map's name", () => {
    const { rows } = raidPlan(player(), maps, "customs");
    expect(rows[0]!.lines).toEqual(["Locate and obtain the hidden valuable cargo"]);
    expect(rows[4]!.lines).toEqual(["Install the third WI-FI Camera inside the industrial plant"]);
  });

  it("has the places of numbered quests, by their numbers", () => {
    const { places } = raidPlan(player(), maps, "customs");
    expect(places).toHaveLength(15);
    expect(places.at(0)!.quests).toEqual([1]);
    expect(places.at(-1)!.quests).toEqual([5]);
  });

  it("says every step left when there are one or two quests", () => {
    const { rows } = raidPlan(player(["courtesy-visit", "big-sale"]), maps, "shoreline");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.lines).toHaveLength(4);
    expect(rows[0]!.lines[0]).toBe("Locate the chairman's house in the abandoned village");
    expect(rows[0]!.side).toBe("");
  });

  it("says when a step counts at night only", () => {
    const [row] = raidPlan(player(["night-sweep"]), maps, "factory").rows;
    expect(row!.lines).toEqual(["Locate and neutralize the hooded men, at night only"]);
    expect(row!.side).toBe("2/5");
  });

  it("lists the quests of a map the map data doesn't have", () => {
    const view = viewOf([makeQuest("a", { steps: [makeStep("s", { maps: ["woods"] })] })]);
    const plan = raidPlan(view, { ...maps, maps: [] }, "woods");
    expect(plan.rows).toMatchObject([{ number: null, lines: ["s"] }]);
    expect(plan.places).toEqual([]);
  });

  it("has no number for a quest with a place only for an optional step", () => {
    const view = viewOf([
      makeQuest("a", {
        steps: [
          makeStep("look", { maps: ["customs"], optional: true }),
          makeStep("kill", { maps: ["customs"], count: 3 }),
          makeStep("leave", { maps: ["customs"] }),
        ],
      }),
    ]);
    const data = { ...maps, maps: [makeMap("customs")], ...placesOf({ look: [spot(0.2, 0.2)] }) };
    const plan = raidPlan(view, data, "customs");
    expect(plan.places).toEqual([]);
    expect(plan.rows).toMatchObject([{ number: null, lines: ["kill (0/3)", "leave"] }]);
  });
});

describe("looseRows", () => {
  it("has the quests for any map, and not the ones that need no raid", () => {
    expect(looseRows(player(), "anyMap").map(({ quest }) => quest.name)).toEqual([
      "Chemical - Part 1",
      "Semiconductor Crisis",
      "Special Equipment",
    ]);
    expect(looseRows(player(["gunsmith-mp-133"], {}), "anyMap")).toEqual([]);
  });

  it("has the ones on a map that isn't listed", () => {
    const view = viewOf([makeQuest("a", { steps: [makeStep("s")] })]);
    expect(looseRows(view, "unlisted")).toMatchObject([{ lines: ["s"] }]);
  });
});

describe("the sentence under the heading", () => {
  const why = (view: QuestView, slug: string) => {
    const on = questMaps(view);
    return whyText(
      on.find((map) => map.slug === slug)!,
      view.yours.length,
      on,
    );
  };

  it("says how many quests are on the map, and if that is the most", () => {
    expect(why(player(), "customs")).toBe(
      "8 of your 20 quests are here, more than on any other map.",
    );
    expect(why(player(), "reserve")).toBe("5 of your 20 quests are here.");
    expect(why(player(["courtesy-visit", "big-sale"]), "shoreline")).toBe(
      "1 of your 2 quests is here.",
    );
    expect(why(player(["night-sweep", "shooter-born-in-heaven"]), "customs")).toBe(
      "Both of your quests are here.",
    );
    expect(why(player(["big-sale"]), "interchange")).toBe("Your only quest is here.");
  });

  it("says when no map is called for", () => {
    expect(looseText(0, 1)).toBe("Your only quest doesn’t need a raid.");
    expect(looseText(1, 1)).toBe("Your only quest doesn’t need a particular map.");
    expect(looseText(0, 2)).toBe("None of them needs a raid.");
    expect(looseText(2, 2)).toBe("None of them needs a particular map.");
    expect(looseText(1, 3)).toBe("1 of your 3 quests needs a raid, but no particular map.");
  });
});
