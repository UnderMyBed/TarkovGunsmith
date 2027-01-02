import { describe, expect, it } from "vitest";
import {
  EMPTY_HIDEOUT_LOG,
  isNewerHideoutLog,
  itemKey,
  parseHideoutLog,
  type HideoutLog,
} from "./log.js";

const WIRES = "5c06779c86f77426e00dd782";
const LOG: HideoutLog = {
  version: 1,
  levels: { generator: 2, "a-station-no-data-has": 1 },
  items: { [WIRES]: 3, [itemKey(WIRES, true)]: 2, "an-item-no-data-has": 1 },
};

describe("parseHideoutLog", () => {
  it("reads back what was stored, with stations and items no data has", () => {
    expect(parseHideoutLog(JSON.stringify(LOG))).toEqual(LOG);
  });

  it("drops only what it can't read, and counts no more than 999 of an item", () => {
    const raw = JSON.stringify({
      version: 1,
      levels: { vents: 0, stash: 1, heating: -1, security: "2", library: 1.5, workbench: 9 },
      items: { a: 999, b: 1000, c: 0, d: -2, e: 1.5, f: null, g: "3" },
    });
    expect(parseHideoutLog(raw)).toEqual({
      version: 1,
      levels: { stash: 1, workbench: 9 },
      items: { a: 999, b: 999 },
    });
    expect(parseHideoutLog('{"version":1,"levels":[2],"items":"no"}')).toEqual(EMPTY_HIDEOUT_LOG);
  });

  it("is null for nothing, text that isn't JSON, and another version", () => {
    for (const raw of [null, "", "{not json", "null", "[]", "{}", '{"version":2}']) {
      expect(parseHideoutLog(raw)).toBeNull();
    }
  });

  it("tells a later version's log from a broken one", () => {
    expect(isNewerHideoutLog('{"version":2,"levels":{}}')).toBe(true);
    for (const raw of [null, "{not json", "{}", JSON.stringify(LOG), '{"version":"2"}']) {
      expect(isNewerHideoutLog(raw)).toBe(false);
    }
  });
});
