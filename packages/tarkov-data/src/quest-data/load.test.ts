import { describe, expect, it } from "vitest";
import { fixtureQuestData } from "../__test-utils__/fixture-snapshot.js";
import { SnapshotVersionError } from "../snapshot/load.js";
import { parseQuestData } from "./load.js";
import { packQuestData, unpackQuestData } from "./packed.js";

const served = async () =>
  JSON.parse(JSON.stringify(packQuestData(await fixtureQuestData()))) as Record<string, unknown>;

describe("parseQuestData", () => {
  it("gives back exactly what was generated, from a smaller file", async () => {
    const data = await fixtureQuestData();
    const file = await served();
    expect(parseQuestData(file)).toEqual(data);
    expect(JSON.stringify(file).length).toBeLessThan(JSON.stringify(data).length * 0.7);
  });

  it.each([
    "https://escapefromtarkov.fandom.com/wiki/Setup",
    "https://escapefromtarkov.fandom.com/wiki/Operation:_Dawn",
    "https://escapefromtarkov.fandom.com/wiki//x",
    "https://elsewhere.example/Setup",
    "",
  ])("keeps the wiki link %j", async (wiki) => {
    const data = await fixtureQuestData();
    const quests = [{ ...data.quests[0]!, wiki, pools: [] }];
    expect(unpackQuestData(packQuestData({ ...data, quests })).quests[0]!.wiki).toBe(wiki);
  });

  it("does not write a quest that names an item or a quest the data lacks", async () => {
    const data = await fixtureQuestData();
    const withQuest = (change: object) => ({
      ...data,
      quests: [{ ...data.quests[0]!, pools: [], ...change }],
    });
    expect(() => packQuestData(withQuest({ given: [{ item: "gone", count: 1 }] }))).toThrow(
      "quests name item gone, which has no name",
    );
    expect(() => packQuestData(withQuest({ pools: [{ atLeast: 1, quests: ["gone"] }] }))).toThrow(
      "a pool names quest gone, which is not held",
    );
  });

  it("refuses quest data of another version with the reload message", async () => {
    const file = await served();
    const run = () => parseQuestData({ ...file, schema: 999 });
    expect(run).toThrow(SnapshotVersionError);
    expect(run).toThrow("Game data was updated. Reload the page.");
  });

  it("refuses anything that is not quest data", async () => {
    const file = await served();
    expect(() => parseQuestData("<!doctype html>")).toThrow(/quests\.json is not a JSON object/);
    for (const key of ["items", "maps", "quests"]) {
      expect(() => parseQuestData({ ...file, [key]: {} })).toThrow(
        `quests.json has no ${key} list`,
      );
    }
    expect(() => parseQuestData({ ...file, traders: [] })).toThrow(
      "quests.json has no traders map",
    );
    expect(() => parseQuestData({ ...file, items: [] })).toThrow(/no item at position/);
    const quests = [{ ...(file.quests as object[])[0], pools: [{ atLeast: 1, quests: [999] }] }];
    expect(() => parseQuestData({ ...file, quests })).toThrow(/no quest at position 999/);
  });
});
