import { describe, expect, it } from "vitest";
import { fixtureClient } from "../__fixtures__/client.js";
import { SnapshotDriftError } from "../snapshot/records.js";
import { buildQuestData, fetchQuestDocuments, questCounts } from "./generate.js";
import { QUEST_FLOORS } from "./limits.js";
import type { QuestDocuments } from "./read.js";
import type { Quest, QuestStep } from "./types.js";

const MARKER = "5991b51486f77447b112d44f";
const RESPIRATOR = "59e7715586f7742ee5789605";
const ROUBLES = "5449016a4bdc2d6f028b456f";
const MILITARY_BATTERY = "5d03794386f77420415576f5";
const CHEMICAL_1 = "5979f9ba86f7740f6c3fe9f2";
const CHEMICAL_4 = "597a0f5686f774273b74f676";
const SHOOTER_6 = "5bc4856986f77454c317bea7";
const SETUP = "5c1234c286f77406fa13baeb";
const DORM_KEY = "593962ca86f774068014d9af";
const SETUP_STEP = "5c1fa9c986f7740de474cb3d";
const TOUGH_GUY = "5d25cf2686f77443e75488d4";
const BAD_HABIT = "5ac3475486f7741d6224abd3";
const WAGER = "61e6e60223374d168a4576a6";
const EASY_MONEY = "66058cb22cee99303f1ba067";
const PSYCHO_SNIPER = "5c0be13186f7746f016734aa";

interface RawStep extends Record<string, unknown> {
  id: string;
  type: string;
  description: string;
  maps: string[];
}
interface RawQuest extends Record<string, unknown> {
  id: string;
  name: string;
  normalizedName: string;
  objectives: RawStep[];
  finishRewards: Record<string, Record<string, unknown>[]>;
  startRewards: { items: Record<string, unknown>[] };
  taskRequirements: Record<string, unknown>[];
  traderRequirements: Record<string, unknown>[];
  failConditions: Record<string, unknown>[];
}
interface RawMap {
  id: string;
  name: string;
  normalizedName: string;
}

/** The captured documents, and typed ways into them for tests that change one. */
async function captured() {
  const docs = await fetchQuestDocuments(fixtureClient());
  const tasks = docs.tasks.tasks as Record<string, RawQuest>;
  const maps = docs.maps.maps as Record<string, RawMap>;
  return {
    docs,
    tasks,
    task: (id: string) => tasks[id]!,
    step: (id: string, index = 0) => tasks[id]!.objectives[index]!,
    maps,
    mapId: (slug: string) => Object.values(maps).find((m) => m.normalizedName === slug)!.id,
  };
}

const build = (docs: QuestDocuments) => buildQuestData(docs, "fixtures");
const questIn = (docs: QuestDocuments, id: string): Quest =>
  build(docs).quests.find((quest) => quest.id === id)!;

function driftOf(run: () => unknown): readonly string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof SnapshotDriftError) return error.problems;
    throw error;
  }
  throw new Error("expected a SnapshotDriftError");
}

/** What a build gives after one change to the captured documents, and what it warns about. */
async function warnedAfter(change: (raw: Awaited<ReturnType<typeof captured>>) => void) {
  const raw = await captured();
  change(raw);
  const warnings: string[] = [];
  const data = buildQuestData(raw.docs, "fixtures", (text) => warnings.push(text));
  return { warnings, quest: (id: string) => data.quests.find((quest) => quest.id === id)! };
}

/** The problems a build has after one change to the captured documents. */
async function problemsAfter(
  change: (raw: Awaited<ReturnType<typeof captured>>) => void,
): Promise<readonly string[]> {
  const raw = await captured();
  change(raw);
  return driftOf(() => build(raw.docs));
}

describe("buildQuestData over the captured documents", () => {
  it("holds every quest, in upstream's order, with the names of all it mentions", async () => {
    const { docs, tasks } = await captured();
    const data = build(docs);
    expect(data).toMatchObject({ schema: 1, source: "fixtures" });
    expect(data.quests.map((q) => q.id)).toEqual(Object.keys(tasks));
    expect(new Set(data.quests.map((q) => q.slug)).size).toBe(data.quests.length);
    expect(new Set(data.quests.map((q) => q.name)).size).toBe(data.quests.length);
    const steps = data.quests.flatMap((q) => q.steps);
    const mentioned = [
      ...steps.flatMap((s) => [
        ...s.items,
        ...s.keys.flat(),
        ...(s.gear?.item ? [s.gear.item] : []),
      ]),
      ...data.quests.flatMap((q) =>
        [...q.rewards.items, ...q.given, ...q.unlocks].map((entry) => entry.item),
      ),
    ];
    expect(Object.keys(data.items).sort()).toEqual([...new Set(mentioned)].sort());
    const maps = data.maps.map((map) => map.slug);
    expect(steps.flatMap((s) => s.maps).filter((slug) => !maps.includes(slug))).toEqual([]);
    expect(data.traders["btr-driver"]).toBe("BTR Driver");
  });

  it("reads what a quest waits for, what fails it and what it gives", async () => {
    const { docs } = await captured();
    expect(questIn(docs, CHEMICAL_4)).toMatchObject({
      slug: "chemical-part-4",
      trader: "skier",
      level: 9,
      faction: null,
      prestige: null,
      hidden: null,
      after: [{ quest: "chemical-part-3", statuses: ["complete"] }],
      failsWith: ["big-customer", "out-of-curiosity"],
      failsIf: null,
      given: [{ item: MARKER, count: 1 }],
    });
    expect(questIn(docs, SHOOTER_6)).toMatchObject({
      loyalty: [{ trader: "jaeger", level: 4 }],
      after: [{ quest: "the-tarkov-shooter-part-5-2", statuses: ["active", "complete"] }],
      rewards: { experience: 65000, money: [{ currency: "RUB", amount: 400000 }] },
      unlocks: [
        { item: "5d383f5d86f7742a15793872", trader: "jaeger", level: 4 },
        { item: "618ba27d9008e4636a67f61d", trader: "jaeger", level: 4 },
      ],
    });
    expect(questIn(docs, TOUGH_GUY).failsIf).toBe("use medicine");
    const raw = await captured();
    raw.task(TOUGH_GUY).failConditions.unshift({ type: "visit", id: "unexplained" });
    expect(questIn(raw.docs, TOUGH_GUY).failsIf).toBe("use medicine");
    raw.task(TOUGH_GUY).failConditions.pop();
    expect(questIn(raw.docs, TOUGH_GUY).failsIf).toBe("");
    expect(questIn(docs, WAGER).reputation).toEqual([
      { trader: "fence", compare: "<=", value: -1 },
    ]);
    expect(questIn(docs, PSYCHO_SNIPER).rewards.other).toEqual([
      "Troubleshooting skill +4",
      "Bolt-action rifles skill +4",
    ]);
  });

  it("says which trader a quest opens", async () => {
    const raw = await captured();
    expect(questIn(raw.docs, EASY_MONEY)).toMatchObject({
      opensTrader: "ref",
      rewards: { other: ["Ref starts trading with you"] },
    });
    expect(questIn(raw.docs, SETUP).opensTrader).toBeNull();
    expect(questCounts(build(raw.docs).quests).opensTrader).toBe(1);
    (raw.task(EASY_MONEY).finishRewards.traderUnlock as unknown[]).push(raw.task(SETUP).trader);
    expect(driftOf(() => build(raw.docs))).toEqual([
      `tasks/${EASY_MONEY}: opens 2 traders, and only one can be held`,
    ]);
  });

  it("lists what a quest opens when it is accepted, too", async () => {
    expect(questIn((await captured()).docs, BAD_HABIT).unlocks).toContainEqual({
      item: "573476f124597737e04bf328",
      station: "Nutrition Unit",
      level: 1,
    });
  });

  it("reads the keys of a step of any type", async () => {
    const raw = await captured();
    raw.step(SETUP).requiredKeys = [[DORM_KEY]];
    expect(questIn(raw.docs, SETUP).steps[0]!.keys).toEqual([[DORM_KEY]]);
  });

  it("names the crafts a quest opens by the station's name", async () => {
    const crafts = build((await captured()).docs)
      .quests.flatMap((q) => q.unlocks)
      .flatMap((unlock) => ("station" in unlock ? [unlock.station] : []));
    expect(crafts).toContain("Workbench");
  });

  it("tells apart what holds a quest back", async () => {
    const quests = build((await captured()).docs).quests;
    const hidden = (slug: string) => quests.find((q) => q.slug === slug)!.hidden;
    expect(hidden("setup")).toBe("variable");
    expect(hidden("gunsmith-mp-133")).toBe("dialogue");
    expect(hidden("chemical-part-4")).toBeNull();
  });

  it("reads how many of a list of quests must be done first, by slug", async () => {
    const raw = await captured();
    const pool = raw.task(CHEMICAL_1).otherRequirements as { value: number; quests: string[] }[];
    const { hidden, pools } = questIn(raw.docs, CHEMICAL_1);
    expect(hidden).toBeNull();
    expect(pools).toEqual([
      { atLeast: 3, quests: pool[0]!.quests.map((id) => raw.task(id).normalizedName) },
    ]);
    expect(pools[0]!.quests).toHaveLength(9);
    expect(questIn(raw.docs, SETUP).pools).toEqual([]);
    // Something unexplained beside a list still holds the quest back.
    const listed = raw.task(CHEMICAL_1).otherRequirements as unknown[];
    listed.push({ type: "dialogue" });
    expect(questIn(raw.docs, CHEMICAL_1)).toMatchObject({ hidden: "dialogue", pools });
    listed.push({ type: "globalVariable" });
    expect(questIn(raw.docs, CHEMICAL_1)).toMatchObject({ hidden: "variable", pools });
  });

  it("includes the quests of both sides, and tells apart those that share a name", async () => {
    const quests = build((await captured()).docs).quests;
    const named = (start: string) =>
      quests.filter((q) => q.name.startsWith(start)).map((q) => [q.name, q.faction]);
    expect(named("The Huntsman Path - Administrator")).toEqual([
      ["The Huntsman Path - Administrator (BEAR)", "BEAR"],
      ["The Huntsman Path - Administrator (USEC)", "USEC"],
    ]);
    expect(named("New Beginning").map(([name]) => name)).toEqual([
      "New Beginning (no prestige)",
      "New Beginning (prestige 1)",
      "New Beginning (prestige 2)",
      "New Beginning (prestige 3)",
    ]);
    expect(named("Battery Change").map(([name]) => name)).toEqual([
      "Battery Change (after Stick in the Wheel)",
      "Battery Change (after Stabilize Business)",
    ]);
  });

  it("adds up a reward listed once per piece, and lists an offer sent twice once", async () => {
    const raw = await captured();
    const reward = raw.task(SHOOTER_6).finishRewards;
    reward.items!.push({ ...reward.items!.at(-1)!, count: 2 });
    reward.offerUnlock!.push({ ...reward.offerUnlock![0]! });
    const before = questIn((await captured()).docs, SHOOTER_6);
    const after = questIn(raw.docs, SHOOTER_6);
    expect(after.unlocks).toEqual(before.unlocks);
    expect(after.rewards.items.at(-1)!.count).toBe(before.rewards.items.at(-1)!.count + 2);
  });

  it("lists Arena once when the maps document has it", async () => {
    const raw = await captured();
    raw.maps.arena = { id: "arena", name: "Arena", normalizedName: "arena" };
    expect(build(raw.docs).maps).toEqual(build((await captured()).docs).maps);
  });

  it("is byte-identical across runs", async () => {
    const run = async () => JSON.stringify(build((await captured()).docs));
    expect(await run()).toBe(await run());
  });
});

describe("the steps of a quest", () => {
  const stepsOf = (docs: QuestDocuments, id: string): readonly QuestStep[] =>
    questIn(docs, id).steps;

  it("makes one step of a find and its hand-over, wherever they sit", async () => {
    const { docs, tasks } = await captured();
    const [step, ...others] = stepsOf(docs, BAD_HABIT);
    expect(others).toEqual([]);
    expect(step).toMatchObject({
      ids: ["5ac5ee9986f7746e7a509a26", "5ac5eff886f7740f43322559"],
      kind: "handIn",
      text: "Find the item in raid: Malboro, Wilston, or Strike cigarettes",
      count: 15,
      foundInRaid: true,
      where: "anyRaid",
    });
    // Vitamins lists the hand-over first. The ids still run find, hand over.
    const vitamins = Object.values(tasks).find((q) => q.normalizedName === "vitamins-bear")!;
    const typeOf = new Map(vitamins.objectives.map((o) => [o.id, o.type]));
    expect(vitamins.objectives.map((o) => o.type).join()).toContain("giveItem,findItem");
    const merged = stepsOf(docs, vitamins.id).find((s) => s.items.includes(RESPIRATOR))!;
    expect(merged.ids.map((id) => typeOf.get(id))).toEqual(["findItem", "giveItem"]);
  });

  it("keeps the map of a find when its hand-over joins it", async () => {
    const raw = await captured();
    raw.step(BAD_HABIT).maps = [raw.mapId("woods")];
    expect(stepsOf(raw.docs, BAD_HABIT)).toMatchObject([
      { kind: "handIn", maps: ["woods"], where: "map" },
    ]);
  });

  it("keeps a find and a hand-over apart when their items, count or need differ", async () => {
    for (const change of [{ count: 14 }, { items: [RESPIRATOR] }, { optional: true }]) {
      const raw = await captured();
      Object.assign(raw.step(BAD_HABIT, 1), change);
      expect(stepsOf(raw.docs, BAD_HABIT).map((s) => s.kind)).toEqual(["findItem", "handIn"]);
    }
    const raw = await captured();
    (raw.step(BAD_HABIT, 1).items as string[]).reverse();
    raw.step(BAD_HABIT, 1).foundInRaid = false;
    expect(stepsOf(raw.docs, BAD_HABIT)).toMatchObject([{ kind: "handIn", foundInRaid: true }]);
  });

  it("counts the versions of one map as that map", async () => {
    const raw = await captured();
    const step = raw.step(SETUP);
    const read = (...slugs: string[]) => {
      step.maps = slugs.map(raw.mapId);
      step.zones = [];
      const [{ maps, time } = { maps: [], time: null }] = stepsOf(raw.docs, SETUP);
      return [maps.join(), time];
    };
    expect(read("factory", "night-factory")).toEqual(["factory", null]);
    expect(read("night-factory")).toEqual(["factory", "night"]);
    expect(read("factory", "woods")).toEqual(["factory,woods", "day"]);
    // Only for kills do the lists mean a time of day; elsewhere the words have to say it.
    step.type = "visit";
    expect(read("factory")).toEqual(["factory", null]);
    expect(read("night-factory")).toEqual(["factory", null]);
    step.description = "Locate the drop spot on night-time Factory";
    expect(read("factory", "night-factory")).toEqual(["factory", "night"]);
    step.description = "Stash a Gas analyzer in the med lab on Daytime Factory";
    expect(read("factory", "night-factory")).toEqual(["factory", "day"]);
    expect(read("customs")).toEqual(["customs", null]);
    step.type = "shoot";
    expect(read("night-factory")).toEqual(["factory", "day"]);
    step.description = "Eliminate Scavs";
    expect(read("ground-zero", "ground-zero-21")).toEqual(["ground-zero", null]);
    expect(read("ground-zero-tutorial")).toEqual(["ground-zero", null]);
    expect(read("the-lab-dark", "the-lab")).toEqual(["the-lab", null]);
  });

  it("finds a map in a zone, else in the text, and Arena only there", async () => {
    const raw = await captured();
    const step = raw.step(SETUP);
    const read = (description: string, zones: string[] = []) => {
      Object.assign(step, { description, maps: [], zones: zones.map((map) => ({ map })) });
      const [{ maps, where } = { maps: [], where: "" }] = stepsOf(raw.docs, SETUP);
      return [maps.join(), where];
    };
    expect(read("Eliminate Scavs", [raw.mapId("woods")])).toEqual(["woods", "map"]);
    expect(read("Eliminate Scavs on Customs", [raw.mapId("woods")])).toEqual(["woods", "map"]);
    expect(read("Eliminate Scavs on Customs")).toEqual(["customs", "map"]);
    expect(read("Win a match in LastHero")).toEqual(["arena", "map"]);
    expect(read("Eliminate Scavs")).toEqual(["", "anyRaid"]);
    Object.assign(step, {
      type: "findQuestItem",
      possibleLocations: [{ map: raw.mapId("woods") }],
    });
    expect(read("Obtain the cargo")).toEqual(["woods", "map"]);
    step.type = "visit";
    expect(read("Locate the cache")).toEqual(["", "unlisted"]);
  });

  it("looks on the quest's one map for an item that need not be found in raid", async () => {
    const raw = await captured();
    const quest = raw.task(SETUP);
    const find = {
      ...raw.step(BAD_HABIT),
      id: "find",
      items: [MILITARY_BATTERY],
      foundInRaid: false,
    };
    quest.objectives.push(find);
    expect(stepsOf(raw.docs, SETUP)[1]).toMatchObject({ maps: ["customs"], where: "map" });
    // The door a key opens says nothing about where the key is.
    find.items = [DORM_KEY];
    expect(stepsOf(raw.docs, SETUP)[1]).toMatchObject({ maps: [], where: "unlisted" });
    find.items = [DORM_KEY, MILITARY_BATTERY];
    expect(stepsOf(raw.docs, SETUP)[1]).toMatchObject({ maps: ["customs"], where: "map" });
    find.foundInRaid = true;
    expect(stepsOf(raw.docs, SETUP)[1]).toMatchObject({ maps: [], where: "anyRaid" });
    Object.assign(find, { foundInRaid: false });
    quest.objectives.push({ ...raw.step(SETUP), id: "elsewhere", maps: [raw.mapId("woods")] });
    expect(stepsOf(raw.docs, SETUP)[1]).toMatchObject({ maps: [], where: "noRaid" });
  });

  it("holds the marker, keys and gear a step needs", async () => {
    const { docs } = await captured();
    expect(stepsOf(docs, CHEMICAL_4)[1]).toMatchObject({ kind: "mark", items: [MARKER] });
    const extortionist = build(docs).quests.find((q) => q.slug === "the-extortionist")!;
    expect(extortionist.steps[0]!.keys).toEqual([["593962ca86f774068014d9af"]]);
    expect(stepsOf(docs, SHOOTER_6)[0]!.gear).toEqual({
      label: "suppressed bolt-action rifle",
      item: "55801eed4bdc2d89578b4588",
    });
    expect(stepsOf(docs, SETUP)[0]!.gear!.label).toBe(
      "Scav gun, Ushanka, and a Scav Vest or JayPC",
    );
  });

  it("pictures gear that is only worn by the first set of it", async () => {
    const raw = await captured();
    Object.assign(raw.step(SETUP), {
      id: "worn",
      description: "Eliminate Scavs while wearing a respirator",
      usingWeapon: [],
      wearing: [[{ id: RESPIRATOR }], [{ id: MARKER }]],
    });
    expect(stepsOf(raw.docs, SETUP)[0]!.gear).toEqual({ label: "respirator", item: RESPIRATOR });
  });

  it("lists no items for a sale, which upstream takes to mean nearly all there are", async () => {
    const sales = build((await captured()).docs)
      .quests.flatMap((q) => q.steps)
      .filter((s) => s.kind === "sellItem");
    expect(sales.length).toBeGreaterThan(0);
    expect(sales.every((s) => s.items.length === 0 && s.where === "noRaid")).toBe(true);
  });
});

describe("what upstream can change without stopping a release", () => {
  it("names nothing wrong in the captures", async () => {
    expect((await warnedAfter(() => undefined)).warnings).toEqual([]);
  });

  it("gives a skill it does not know upstream's name for it", async () => {
    const { quest, warnings } = await warnedAfter(({ task }) => {
      task(SETUP).finishRewards.skillLevelReward = [{ skill: "BotReload", level: 2 }];
    });
    expect(quest(SETUP).rewards.other).toEqual(["Bot reload skill +2"]);
    expect(warnings).toEqual([`tasks/${SETUP}: skill BotReload has no name here`]);
  });

  it("warns of each fail condition without words, beside a worded one too", async () => {
    const { quest, warnings } = await warnedAfter(({ task }) => {
      task(TOUGH_GUY).failConditions.push({ type: "visit", id: "a" }, { type: "visit", id: "b" });
      task(SETUP).failConditions = [{ type: "visit", id: "c" }];
    });
    expect(quest(TOUGH_GUY).failsIf).toBe("use medicine");
    expect(quest(SETUP).failsIf).toBe("");
    expect([...warnings].sort()).toEqual(
      [
        `tasks/${TOUGH_GUY}: no words for fail condition a`,
        `tasks/${TOUGH_GUY}: no words for fail condition b`,
        `tasks/${SETUP}: no words for fail condition c`,
      ].sort(),
    );
  });

  it("gives a quest without a usable wiki link none", async () => {
    for (const wikiLink of [undefined, null, "", "javascript:alert(1)"]) {
      const { quest, warnings } = await warnedAfter(({ task }) => {
        task(SETUP).wikiLink = wikiLink;
      });
      expect(quest(SETUP).wiki).toBe("");
      expect(warnings).toEqual([`tasks/${SETUP}: no wiki link`]);
    }
  });

  it("words gear from the step's text when its hand-written label no longer applies", async () => {
    const { quest } = await warnedAfter(({ step }) => {
      step(SETUP).id = "moved";
    });
    expect(quest(SETUP).steps[0]!.gear!.label).not.toMatch(/Ushanka/);
  });
});

describe("buildQuestData strictness", () => {
  it("names each document of the wrong shape", async () => {
    const { docs } = await captured();
    const broken = { ...docs, maps: {}, hideout: null } as unknown as QuestDocuments;
    expect(driftOf(() => build(broken))).toEqual([
      "hideout: expected an id-keyed object",
      "maps: expected `maps` map",
    ]);
  });

  it("fails on a type of step, requirement or status it does not know", async () => {
    const problems = await problemsAfter(({ task, step }) => {
      step(SETUP).type = "teleport";
      task(CHEMICAL_4).taskRequirements[0]!.status = ["paused"];
      task(SHOOTER_6).traderRequirements[0]!.requirementType = "mood";
      task(TOUGH_GUY).otherRequirements = [{ type: "weather" }];
      task(WAGER).factionName = "Scav";
      task(BAD_HABIT).failConditions = [
        { type: "taskStatus", task: CHEMICAL_4, status: ["failed"] },
      ];
    });
    expect(
      await problemsAfter(({ task }) => {
        task(SETUP).failConditions = [{ type: "extract", id: "x", count: 1 }];
      }),
    ).toEqual([`tasks/${SETUP}: failConditions.0.exitStatus: an extract condition needs one`]);
    expect(problems).toContainEqual(
      `tasks/${SETUP}: objectives[0]: unknown objective type "teleport"`,
    );
    for (const id of [CHEMICAL_4, SHOOTER_6, TOUGH_GUY, WAGER, BAD_HABIT]) {
      expect(problems.join("\n")).toContain(`tasks/${id}`);
    }
  });

  it("fails on a step without a field its type needs", async () => {
    const needs: [string, number, string][] = [
      [SETUP, 0, "maps"],
      [SETUP, 0, "zones"],
      [SETUP, 0, "count"],
      [SETUP, 0, "usingWeapon"],
      [SETUP, 0, "wearing"],
      [SETUP, 0, "optional"],
      [BAD_HABIT, 0, "items"],
      [BAD_HABIT, 0, "foundInRaid"],
      [CHEMICAL_4, 1, "markerItem"],
    ];
    for (const [quest, index, field] of needs) {
      const problems = await problemsAfter(({ step }) => {
        delete step(quest, index)[field];
      });
      expect(problems.join("\n"), field).toContain(`tasks/${quest}: objectives[${index}]`);
      expect(problems.join("\n"), field).toContain(field);
    }
  });

  it("names every id that leads nowhere", async () => {
    const problems = await problemsAfter(({ task, step }) => {
      step(SETUP).maps = ["no-map"];
      step(SETUP).usingWeapon = ["no-gun"];
      step(BAD_HABIT).items = ["no-item"];
      step(CHEMICAL_4).requiredKeys = [["no-key"]];
      task(CHEMICAL_4).taskRequirements[0]!.task = "no-quest";
      task(CHEMICAL_4).failConditions[0]!.task = "no-rival";
      task(CHEMICAL_4).startRewards.items[0]!.item = "no-gift";
      const rewards = task(SHOOTER_6).finishRewards;
      rewards.items![0]!.item = "no-reward";
      rewards.offerUnlock![0]!.item = "no-offer";
      rewards.offerUnlock![1]!.trader = "no-trader";
      rewards.craftUnlock = [{ item: MARKER, station: "no-station", level: 1 }];
      task(TOUGH_GUY).trader = "nobody";
      task(WAGER).requiredPrestige = "no-prestige";
    });
    const gone = [
      ["no-map", "maps"],
      ["no-gun", "items"],
      ["no-item", "items"],
      ["no-key", "items"],
      ["no-quest", "tasks"],
      ["no-rival", "tasks"],
      ["no-gift", "items"],
      ["no-reward", "items"],
      ["no-offer", "items"],
      ["no-trader", "traders"],
      ["no-station", "hideout"],
      ["nobody", "traders"],
      ["no-prestige", "tasks"],
    ];
    for (const [id, document] of gone) {
      expect(problems.filter((p) => p.includes(`${id}`)).join(), id).toContain(
        `not in the ${document} document`,
      );
    }
  });

  it("fails on a trader's level that is not a least one", async () => {
    const problems = await problemsAfter(({ task }) => {
      task(SHOOTER_6).traderRequirements[0]!.compareMethod = "<=";
    });
    expect(problems).toEqual([
      expect.stringContaining(`tasks/${SHOOTER_6}: traderRequirements.0.compareMethod`),
    ]);
  });

  it("fails on a list of quests it cannot count", async () => {
    const poolProblems = (change: object) =>
      problemsAfter(({ task }) => {
        Object.assign((task(CHEMICAL_1).otherRequirements as object[])[0]!, change);
      });
    expect(await poolProblems({ quests: [SETUP, "no-quest"], value: 1 })).toEqual([
      `tasks/${CHEMICAL_1}: counts no-quest, which is not in the tasks document`,
    ]);
    expect(await poolProblems({ value: 10 })).toEqual([
      `tasks/${CHEMICAL_1}: asks for 10 of 9 quests`,
    ]);
    // One listed twice counts once, and a quest cannot wait for itself.
    expect(await poolProblems({ quests: [SETUP, SETUP, CHEMICAL_1], value: 2 })).toEqual([
      `tasks/${CHEMICAL_1}: asks for 2 of 1 quests`,
    ]);
    const changes: [object, string][] = [
      [{ value: 0 }, "value"],
      [{ value: 1.5 }, "value"],
      [{ compareMethod: "<=" }, "compareMethod"],
      [{ quests: undefined }, "quests"],
    ];
    for (const [change, field] of changes) {
      const problems = await poolProblems(change);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(`tasks/${CHEMICAL_1}: otherRequirements.0.${field}`);
    }
  });

  it("fails on two quests with one slug, two steps with one id, and a map that is gone", async () => {
    expect(
      await problemsAfter(({ task }) => {
        task(SETUP).normalizedName = "chemical-part-4";
      }),
    ).toContainEqual(expect.stringMatching(/another quest shares its slug/));
    expect(
      await problemsAfter(({ step }) => {
        step(SETUP).id = step(TOUGH_GUY).id;
      }),
    ).toContainEqual(expect.stringMatching(/is listed twice/));
    expect(
      await problemsAfter(({ maps, mapId }) => {
        maps[mapId("night-factory")]!.normalizedName = "factory-at-night";
      }),
    ).toContain("maps: no map is called night-factory");
  });

  it("fails on text that is still a translation key", async () => {
    const problems = await problemsAfter(({ task, step, maps, mapId, docs }) => {
      task(SETUP).name = `${SETUP} name`;
      step(BAD_HABIT).description = step(BAD_HABIT).id;
      maps[mapId("woods")]!.name = `${mapId("woods")} Name`;
      (docs.items.items[RESPIRATOR] as { name: string }).name = `${RESPIRATOR} Name`;
    });
    expect(problems.filter((p) => p.includes("translation key"))).toHaveLength(4);
  });

  it("fails on a map or an item it cannot read", async () => {
    const problems = await problemsAfter(({ docs, maps, mapId }) => {
      maps[mapId("woods")]!.name = "";
      delete (docs.items.items[RESPIRATOR] as { shortName?: string }).shortName;
    });
    const { mapId } = await captured();
    expect(problems.join("\n")).toContain(`maps/${mapId("woods")}: name`);
    expect(problems.join("\n")).toContain(`items/${RESPIRATOR}: shortName`);
  });

  it("fails when no item carries a timestamp", async () => {
    const problems = await problemsAfter(({ docs }) => {
      for (const item of Object.values(docs.items.items))
        delete (item as { updated?: unknown }).updated;
    });
    expect(problems).toContain("items: no item carries an `updated` timestamp");
  });
});

describe("buildQuestData from upstream", () => {
  it("holds the counts to their floors, and warns of hand-written texts nothing uses", async () => {
    const { docs } = await captured();
    const counts = questCounts(build(docs).quests) as Record<string, number>;
    const warnings: string[] = [];
    const problems = driftOf(() => buildQuestData(docs, "upstream", (w) => warnings.push(w)));
    expect(problems.join("\n")).not.toContain("hand-written");
    const below = Object.entries(QUEST_FLOORS)
      .filter(([key, floor]) => counts[key]! < floor)
      .map(([key]) => key);
    expect(below).toContain("quests");
    for (const key of below) {
      expect(
        problems.some((p) => p.startsWith(`floors: ${key} `)),
        key,
      ).toBe(true);
    }
    // Setup is captured; Slaughterhouse is not.
    const stale = warnings.join("\n");
    expect(stale).toContain("63a9b3d7813bba58a50c9ee9, which has a hand-written gear label");
    expect(stale).toContain("5f04539a29383318cb417b44, which has a hand-written text");
    expect(stale).not.toContain(SETUP_STEP);
    expect(stale).not.toContain("5d25d0d186f7740a22515975");
  });

  it("fails when many kills turn to daytime, as when Night Factory leaves the lists", async () => {
    const raw = await captured();
    const kill = { ...raw.step(SETUP), maps: [raw.mapId("factory")], zones: [] };
    const kills = Array.from({ length: 11 }, (_, n) => ({ ...kill, id: `kill-${n}` }));
    raw.task(SETUP).objectives.push(...kills.slice(1));
    const byDay = () =>
      driftOf(() => buildQuestData(raw.docs, "upstream")).filter((p) => p.includes("by day"));
    expect(byDay()).toEqual([]);
    raw.task(SETUP).objectives.push(kills[0]!);
    expect(byDay()).toEqual([
      "maps: 11 steps are by day only, more than 10; is night-factory missing from the lists?",
    ]);
  });

  it("counts apart what one renamed field would empty", async () => {
    const before = questCounts(build((await captured()).docs).quests);
    const emptied = async (change: (quest: RawQuest) => void) => {
      const raw = await captured();
      Object.values(raw.tasks).forEach(change);
      const after = questCounts(build(raw.docs).quests) as Record<string, number>;
      return Object.entries(before)
        .filter(([key, count]) => count > 0 && after[key] === 0)
        .map(([key]) => key);
    };
    expect(await emptied((q) => delete q.otherRequirements)).toEqual([
      "pools",
      "hiddenVariable",
      "hiddenDialogue",
    ]);
    expect(await emptied((q) => q.objectives.forEach((o) => delete o.requiredKeys))).toEqual([
      "visitKeys",
      "questItemKeys",
      "plantKeys",
    ]);
    const unworded = (q: RawQuest) =>
      q.failConditions.forEach((c) => {
        if (c.type !== "taskStatus") Object.assign(c, { id: "gone", type: "visit" });
      });
    expect(await emptied(unworded)).toEqual(["failsIf"]);
    expect(await emptied((q) => delete q.requiredPrestige)).toEqual(["prestige"]);
  });
});

describe("money", () => {
  it("is not listed as an item", async () => {
    const quests = build((await captured()).docs).quests;
    expect(quests.flatMap((q) => q.rewards.items).some(({ item }) => item === ROUBLES)).toBe(false);
  });
});
