import { describe, expect, it } from "vitest";
import { itemKey, stationLevel, type HideoutLog } from "@tarkov/data";
import { buildUpgrade, setStationLevel, undoChange } from "./changes.js";
import { setItemCount, tickItem, typedCount, type TickMemory } from "./counts.js";
import {
  BOOK,
  counts,
  DATA,
  DESIGN_GATE,
  DESIGN_LEVELS,
  DESIGN_LOG,
  itemId,
  logOf,
  see,
  upgrade,
} from "./testing.js";

const input = (log: HideoutLog = DESIGN_LOG) => ({ book: BOOK, log, gate: DESIGN_GATE });
const build = (name: string, log?: HideoutLog) => buildUpgrade(input(log), upgrade(name));
const set = (slug: string, level: number, log?: HideoutLog) =>
  setStationLevel(input(log), BOOK.stations.get(slug)!, level);
const undo = (log: HideoutLog, change: ReturnType<typeof build>) =>
  undoChange(BOOK, log, change.undo);

describe("building an upgrade", () => {
  it("takes its items off the counts and leaves the rest", () => {
    const { log, text } = build("Rest Space 3");
    expect(log.levels["rest-space"]).toBe(3);
    expect(log.items).toMatchObject(counts("3 Bundle of wires", "1 Power cord", "7 Bolts"));
    expect(log.items).not.toHaveProperty(itemId("Capacitors"));
    expect(log.items).toMatchObject(counts("2 Capacitors*"));
    expect(text).toBe(
      "Rest Space is now level 3. You can now work on Library 1. Level 3’s items came off your counts.",
    );
  });

  it("raises what it needs, and says whose items it left alone", () => {
    const { log, text } = build("Shooting Range 2");
    expect(log.levels).toMatchObject({ "shooting-range": 2, illumination: 3 });
    expect(text).toContain(
      "Shooting Range is now level 2. Set Illumination 3 too, because it needs it.",
    );
    expect(text).toContain("Only level 2’s items came off your counts.");
    expect(log.items).toMatchObject(counts("2 Capacitors*"));
  });

  it("names three other stations at most", () => {
    const { text } = build("Booze Generator 1");
    expect(text).toMatch(
      /^Booze Generator is now level 1\. Set [^,]+, [^,]+, [^,]+ and \d+ more too, because it needs them\. You can now work on \d+ more upgrades\. Only level 1’s items came off your counts\.$/,
    );
  });

  it("says nothing of items when the player had none of them", () => {
    expect(build("Cultist Circle 1", logOf(DESIGN_LEVELS)).text).toBe(
      "Cultist Circle is now level 1.",
    );
  });

  it("does nothing twice, as when another tab was first", () => {
    const { log } = build("Rest Space 3");
    const again = build("Rest Space 3", log);
    expect(again.log).toBe(log);
    expect(again.text).toBe("Rest Space is already level 3.");
    expect(undo(log, again)).toEqual(log);
  });

  it("doesn't offer the event's station", () => {
    expect(build("Generator 1", logOf()).text).not.toContain("Christmas");
  });
});

describe("setting a level", () => {
  it("lowers what needs it, and keeps every count", () => {
    const { log, text } = set("vents", 0);
    expect(log.levels["vents"] ?? 0).toBe(0);
    expect(log.items).toEqual(DESIGN_LOG.items);
    expect(text).toMatch(
      /^Vents set to not built\. Lowered [^,]+, [^,]+, [^,]+ and \d+ more too, because they need it\.$/,
    );
  });

  it("keeps to the levels there are", () => {
    expect(set("stash", 0).text).toMatch(/^Stash set to level 1\./);
    expect(set("library", 9).log.levels["library"]).toBe(1);
  });

  it("says so in the singular", () => {
    expect(
      set("rest-space", 2, logOf({ ...DESIGN_LEVELS, "rest-space": 3, library: 1 })).text,
    ).toBe("Rest Space set to level 2. Lowered Library to 0 too, because it needs it.");
  });

  it("keeps the stations and items the data doesn't have, through an undo too", () => {
    const log = logOf({ sauna: 2, vents: 9 }, { gone: 4 });
    const change = set("generator", 1, log);
    expect(change.log.levels).toMatchObject({ sauna: 2, security: 1, generator: 1 });
    expect(change.log.items).toEqual({ gone: 4 });
    expect(undo(change.log, change)).toEqual(log);
  });
});

describe("levels the game can't have", () => {
  const log = logOf({ vents: 99, gone: 2 });

  it("are shown with what they need", () => {
    const { levels } = see({ log });
    expect([levels.get("vents"), levels.get("generator"), levels.get("security")]).toEqual([
      3, 1, 1,
    ]);
  });

  it("are stored that way with the next change, and come back as they were", () => {
    const change = set("heating", 1, log);
    expect(change.text).toBe("Heating set to level 1.");
    expect(change.log.levels).toEqual({
      vents: 99,
      gone: 2,
      generator: 1,
      security: 1,
      heating: 1,
    });
    expect(undo(change.log, change)).toEqual(log);
    const since = set("medstation", 1, change.log).log;
    expect(undo(since, change).levels).toEqual({
      ...{ vents: 99, gone: 2, generator: 1, security: 1, medstation: 1 },
    });
    const built = build("Generator 1", log);
    expect(built.log).toBe(log);
    expect(build("Generator 2", log).log.levels).toMatchObject({ generator: 2, security: 1 });
  });
});

describe("undoing", () => {
  it("keeps what was counted since", () => {
    const change = build("Rest Space 3");
    const wires = itemId("Bundle of wires");
    const since = setItemCount(setItemCount(change.log, wires, 5), "gone", 1);
    const back = undo(since, change);
    expect(back.items).toEqual({ ...DESIGN_LOG.items, [wires]: 15, gone: 1 });
    expect(back.levels).toEqual(DESIGN_LOG.levels);
  });

  it("keeps levels possible when others were set since", () => {
    const change = build("Rest Space 3");
    const since = set("library", 1, set("heating", 3, change.log).log).log;
    const back = undo(since, change);
    expect(back.levels).toMatchObject({ "rest-space": 2, heating: 3 });
    expect(back.levels["library"] ?? 0).toBe(0);
  });
});

describe("counting items", () => {
  it("keeps counts between none and 999", () => {
    const at = (count: number) => setItemCount(logOf({}, { a: 5 }), "a", count).items;
    expect([7, 1_500, 2.9, 0, -3, NaN].map(at)).toEqual([
      { a: 7 },
      { a: 999 },
      { a: 2 },
      {},
      {},
      {},
    ]);
    expect(["", "12", "1 2x", "x"].map(typedCount)).toEqual([0, 12, 12, 0]);
  });

  it("gives back what was there when a box is ticked twice", () => {
    const click = (from: number, need: number, times: number) => {
      let state: { log: HideoutLog; memory: TickMemory } = {
        log: logOf({}, { a: from }),
        memory: {},
      };
      return Array.from({ length: times }, () => {
        state = tickItem(state.log, state.memory, "a", need);
        return state.log.items["a"] ?? 0;
      });
    };
    expect(click(3, 10, 3)).toEqual([10, 3, 10]);
    expect(click(13, 10, 3)).toEqual([0, 13, 0]);
    expect(click(0, 1, 2)).toEqual([1, 0]);
    // Ticked off for an upgrade that needs 10, then unticked for one that needs 4.
    const ticked = tickItem(logOf({}, { a: 6 }), {}, "a", 10);
    expect(tickItem(ticked.log, ticked.memory, "a", 4).log.items).toEqual({});
  });
});

/** The same numbers every run. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return (state >> 8) % below;
  };
}

describe("whatever the player does", () => {
  const upgrades = [...BOOK.upgrades.values()];
  const keys = upgrades.flatMap(({ items }) => items.map(({ key }) => key));
  const isPossible = ({ levels }: HideoutLog) => {
    const at = new Map(DATA.stations.map((one) => [one.slug, stationLevel(one, levels)]));
    return DATA.stations.every((one) =>
      one.levels
        .slice(0, at.get(one.slug))
        .every((level) => level.stations.every((need) => at.get(need.station)! >= need.level)),
    );
  };

  it.each([1, 2, 3, 4, 5, 6])(
    "leaves a hideout the game can have, and can undo it (%i)",
    (seed) => {
      const pick = random(seed);
      let log = seed % 2 === 0 ? logOf() : DESIGN_LOG;
      let memory: TickMemory = {};
      for (let step = 0; step < 300; step += 1) {
        const kind = pick(4);
        const key = keys[pick(keys.length)]!;
        if (kind === 0) log = setItemCount(log, key, pick(60) - 10);
        else if (kind === 1) ({ log, memory } = tickItem(log, memory, key, 1 + pick(20)));
        else {
          const one = upgrades[pick(upgrades.length)]!;
          const change =
            kind === 2
              ? buildUpgrade(input(log), one)
              : setStationLevel(input(log), one.station, pick(one.station.levels.length + 1));
          expect(undoChange(BOOK, change.log, change.undo)).toEqual(log);
          const since = upgrades[pick(upgrades.length)]!;
          const moved = setStationLevel(input(change.log), since.station, since.level).log;
          expect(isPossible(undoChange(BOOK, moved, change.undo))).toBe(true);
          log = change.log;
        }
        expect(isPossible(log)).toBe(true);
        expect(
          Object.values(log.items).every((n) => Number.isInteger(n) && n > 0 && n < 1_000),
        ).toBe(true);
        expect(stationLevel(BOOK.stations.get("stash")!, log.levels)).toBeGreaterThan(0);
      }
    },
  );
});

it("counts found in raid under its own key", () => {
  expect(upgrade("Illumination 3").items[0]?.key).toBe(itemKey(itemId("Capacitors"), true));
});
