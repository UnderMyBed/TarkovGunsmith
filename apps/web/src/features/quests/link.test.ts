import { beforeAll, describe, expect, it } from "vitest";
import { capturedQuestData } from "../../test/captured-data.js";
import { LL2_PROFILE } from "../../test/m4a1-24.js";
import { DESIGN_QUEST_LOG } from "../../test/quest-player.js";
import { questBook, type QuestBook } from "./book.js";
import { openLink, type QuestChoices } from "./link.js";
import { ALL_MAPS } from "./maps.js";
import { progressOf } from "./testing.js";
import { questView, type QuestView } from "./view.js";

let book: QuestBook;
let view: QuestView;
const see = (active: readonly string[], done: readonly string[] = []) => {
  const { progress } = DESIGN_QUEST_LOG;
  return questView({ book, progress: progressOf({ active, done, progress }), gate: LL2_PROFILE });
};
beforeAll(async () => {
  book = questBook(await capturedQuestData());
  view = see(DESIGN_QUEST_LOG.active);
});

const now: QuestChoices = { tab: "yours", trader: "jaeger", map: "woods" };

describe("openLink", () => {
  it("changes nothing for a link that asks for nothing, or for what isn't there", () => {
    const same = { choices: now, chosen: null, showsAll: false };
    expect(openLink(view, {}, now)).toEqual(same);
    expect(openLink(view, { quest: "no-such-quest", map: "no-such-map" }, now)).toEqual(same);
  });

  it("opens a quest on the map it names, whatever trader was picked", () => {
    expect(openLink(view, { quest: "the-extortionist", map: "customs" }, now)).toEqual({
      choices: { tab: "yours", trader: null, map: "customs" },
      chosen: "the-extortionist",
      showsAll: false,
    });
  });

  it("shows all maps when the quest isn't on the one it names", () => {
    const { choices } = openLink(view, { quest: "the-extortionist", map: "reserve" }, now);
    expect(choices.map).toBe(ALL_MAPS);
  });

  it("keeps the map for a quest alone, or with a map there isn't", () => {
    for (const map of [undefined, "no-such-map"]) {
      const link = { quest: "the-extortionist", ...(map !== undefined && { map }) };
      expect(openLink(view, link, now)).toMatchObject({
        choices: { map: "woods" },
        chosen: "the-extortionist",
      });
    }
  });

  it("opens the player's quests on a map alone, and ignores one they have none on", () => {
    expect(openLink(view, { map: "reserve" }, { ...now, tab: "done" })).toEqual({
      choices: { tab: "yours", trader: null, map: "reserve" },
      chosen: null,
      showsAll: false,
    });
    expect(openLink(see(["the-extortionist"]), { map: "reserve" }, now).choices).toBe(now);
  });

  it("finds a quest that isn't the player's in the list it is in", () => {
    const without = see([], ["the-extortionist"]);
    expect(openLink(without, { quest: "the-extortionist" }, now).choices.tab).toBe("done");
  });

  it("shows the whole list for a quest past its first rows", () => {
    const fresh = see([]);
    const all = [...fresh.states].filter(([, state]) => state === "locked");
    const opened = all.map(([quest]) => openLink(fresh, { quest }, now));
    expect(opened.every(({ choices }) => choices.tab === "locked")).toBe(true);
    expect(opened.filter(({ showsAll }) => !showsAll)).toHaveLength(Math.min(all.length, 40));
    expect(all.length).toBeGreaterThan(40);
  });
});
