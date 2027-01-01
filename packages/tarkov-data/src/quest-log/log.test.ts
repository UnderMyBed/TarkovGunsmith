import { describe, expect, it } from "vitest";
import { EMPTY_QUEST_LOG, isNewerQuestLog, parseQuestLog, type QuestLog } from "./log.js";

const LOG: QuestLog = {
  version: 1,
  faction: "BEAR",
  active: ["debut", "a-quest-no-data-has"],
  failed: ["chemical-part-4"],
  progress: { "5979fc9286f77426d702a0f5": 1, "a-step-no-data-has": 3 },
  heldDone: ["first-in-line"],
};

describe("parseQuestLog", () => {
  it("reads back what was stored, with quests and steps no data has", () => {
    expect(parseQuestLog(JSON.stringify(LOG))).toEqual(LOG);
  });

  it("keeps 1,500 finished quests: a cap would read a long list as none", () => {
    const heldDone = Array.from({ length: 1500 }, (_, i) => `q${i}`);
    expect(parseQuestLog(JSON.stringify({ ...LOG, heldDone }))?.heldDone).toEqual(heldDone);
  });

  it("drops only what it can't read, and a quest listed twice", () => {
    const raw = JSON.stringify({
      version: 1,
      faction: "SCAV",
      active: ["debut", 3, "debut", ""],
      failed: "no",
      progress: { a: 2, b: -1, c: "x", d: 1.5, e: 0 },
    });
    expect(parseQuestLog(raw)).toEqual({
      ...EMPTY_QUEST_LOG,
      active: ["debut"],
      progress: { a: 2 },
    });
  });

  it("is null for nothing, text that isn't JSON, and another version", () => {
    for (const raw of [null, "", "{not json", "null", "[]", "{}", '{"version":2}']) {
      expect(parseQuestLog(raw)).toBeNull();
    }
  });

  it("tells a later version's log from a broken one", () => {
    expect(isNewerQuestLog('{"version":2,"active":["debut"]}')).toBe(true);
    for (const raw of [null, "{not json", "{}", JSON.stringify(LOG), '{"version":"2"}']) {
      expect(isNewerQuestLog(raw)).toBe(false);
    }
  });
});
