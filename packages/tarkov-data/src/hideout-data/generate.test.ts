import { describe, expect, it } from "vitest";
import { fixtureClient } from "../__fixtures__/client.js";
import type { AmmoDocuments } from "../ammo-data/read.js";
import { extractPrices } from "../prices/table.js";
import { buildQuestData, fetchQuestDocuments } from "../quest-data/generate.js";
import { SnapshotDriftError } from "../snapshot/records.js";
import { buildHideoutData } from "./generate.js";
import { HIDEOUT_FLOORS } from "./limits.js";
import type { HideoutData } from "./types.js";

const ROUBLES = "5449016a4bdc2d6f028b456f";
const DOLLARS = "5696686a4bdc2da3298b456a";
const EUROS = "569668774bdc2da2298b4568";
const CAMERA = "5b4391a586f7745321235ab2";
const TOOLSET = "590c2e1186f77425357b6124";
const AK74M = "5acf7db286f7743a9c7092e3";

interface RawLevel {
  id: string;
  level: number;
  itemRequirements: Record<string, unknown>[];
  stationLevelRequirements: Record<string, unknown>[];
  traderRequirements: Record<string, unknown>[];
  bonuses: Record<string, unknown>[];
}
interface RawStation extends Record<string, unknown> {
  id: string;
  normalizedName: string;
  levels: RawLevel[];
}
interface RawCraft extends Record<string, unknown> {
  id: string;
  requiredItems: Record<string, unknown>[];
}

/** The captured documents, and typed ways into them for tests that change one. */
async function captured() {
  const docs = await fetchQuestDocuments(fixtureClient());
  const stations = docs.hideout as Record<string, RawStation>;
  const crafts = docs.crafts as RawCraft[];
  return {
    docs,
    stations,
    station: (slug: string) => Object.values(stations).find((s) => s.normalizedName === slug)!,
    crafts,
    craft: (id: string) => crafts.find((c) => c.id === id)!,
    items: docs.items.items as Record<string, Record<string, unknown>>,
  };
}
type Captured = Awaited<ReturnType<typeof captured>>;

const { quests } = buildQuestData(await fetchQuestDocuments(fixtureClient()), "fixtures");
const build = (docs: AmmoDocuments) => buildHideoutData(docs, quests, "fixtures");
const stationIn = (data: HideoutData, slug: string) => data.stations.find((s) => s.slug === slug)!;
const craftIn = (data: HideoutData, id: string) => data.crafts.find((c) => c.id === id)!;

function driftOf(run: () => unknown): readonly string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof SnapshotDriftError) return error.problems;
    throw error;
  }
  throw new Error("expected a SnapshotDriftError");
}

/** The problems a build has after one change to the captured documents. */
async function problemsAfter(change: (raw: Captured) => void): Promise<readonly string[]> {
  const raw = await captured();
  change(raw);
  return driftOf(() => build(raw.docs));
}

describe("buildHideoutData over the captured documents", () => {
  it("holds every station and level, in the order the page lists them", async () => {
    const { docs, stations } = await captured();
    const data = build(docs);
    expect(data).toMatchObject({ schema: 1, source: "fixtures" });
    expect(data.stations.map((s) => s.slug)).toEqual([
      ...["generator", "workbench", "medstation", "nutrition-unit", "lavatory", "water-collector"],
      ...["vents", "security", "heating", "illumination", "rest-space", "stash"],
      ...["intelligence-center", "shooting-range", "defective-wall", "gym", "library", "scav-case"],
      ...["bitcoin-farm", "air-filtering-unit", "booze-generator", "solar-power", "hall-of-fame"],
      ...["weapon-rack", "gear-rack", "cultist-circle", "christmas-tree"],
    ]);
    for (const station of data.stations) {
      expect(station.levels.map((l) => l.id)).toEqual(
        stations[station.id]!.levels.map((l) => l.id),
      );
    }
    expect(stationIn(data, "stash")).toMatchObject({
      name: "Stash",
      picture: "https://assets.tarkov.dev/station-stash.png",
    });
    expect(stationIn(data, "defective-wall").levels).toHaveLength(6);
  });

  it("puts a station it has no place for last", async () => {
    const { docs, station } = await captured();
    station("generator").normalizedName = "new-station";
    expect(build(docs).stations.at(-1)!.slug).toBe("new-station");
  });

  it("reads what a level takes and gives, with money apart", async () => {
    const data = build((await captured()).docs);
    expect(stationIn(data, "nutrition-unit").levels[2]).toMatchObject({
      seconds: 50400,
      cash: [{ item: ROUBLES, count: 125000 }],
      stations: expect.arrayContaining([{ station: "generator", level: 2 }]) as unknown,
      skills: [{ name: "Metabolism", level: 3 }],
      gives: ["Energy regeneration +30%", "Hydration regeneration +20%"],
    });
    expect(stationIn(data, "library").levels[0]!.skills[0]!.name).toBe("Hideout Management");
    const needs = data.stations.flatMap((s) => s.levels).flatMap((l) => l.items);
    expect(new Set(needs.map((n) => n.foundInRaid))).toEqual(new Set([true, false]));
    expect(needs.filter((n) => [ROUBLES, DOLLARS, EUROS].includes(n.item))).toEqual([]);
    expect(data.stations.flatMap((s) => s.levels).flatMap((l) => l.traders)).not.toEqual([]);
  });

  it("leaves out a station's need of itself", async () => {
    const data = build((await captured()).docs);
    for (const { slug, levels } of data.stations) {
      expect(levels.flatMap((l) => l.stations).filter((s) => s.station === slug)).toEqual([]);
    }
  });

  it("leaves out crafts of some editions, the Bitcoin Farm's and the Christmas Tree's", async () => {
    const { docs, crafts } = await captured();
    const data = build(docs);
    const left = ["66509e8c9398c9c9e10a31bb", "5d5c205bd582a50d042a3c0e"];
    left.push("61b9d9deef9a1b5d6a798986");
    const all = crafts.map((c) => c.id);
    expect(all).toEqual(expect.arrayContaining(left));
    expect(data.crafts.map((c) => c.id)).toEqual(all.filter((id) => !left.includes(id)));
  });

  it("hands back tools, and uses up a part that only has to work", async () => {
    const data = build((await captured()).docs);
    expect(craftIn(data, "5de021b30f6d581e965bcde7")).toMatchObject({
      station: "workbench",
      level: 1,
      makes: { count: 5 },
      parts: [{ tool: false }, { tool: true }],
      quest: null,
      questItem: false,
    });
    expect(craftIn(data, "5d5589c1f934db045e6c5492").parts[0]!.count).toBe(0.66);
  });

  it("names the quest that opens a craft, and marks one that takes a quest's item", async () => {
    const data = build((await captured()).docs);
    expect(craftIn(data, "6002eec9cc73cd34ac64188a").quest).toBe("chemical-part-2");
    expect(data.quests["chemical-part-2"]).toBe("Chemical - Part 2");
    expect(craftIn(data, "690a89f3f986495a06051d5b").questItem).toBe(true);
  });

  it("tells quests that share a name apart as the Quests page does", async () => {
    const { docs } = await captured();
    const tasks = docs.tasks.tasks as Record<string, Record<string, unknown>>;
    const [id, task] = Object.entries(tasks).find(
      ([, { normalizedName }]) => normalizedName === "chemical-part-2",
    )!;
    const steps = task.objectives as { id: string }[];
    tasks["the-other"] = {
      ...task,
      id: "the-other",
      factionName: "USEC",
      normalizedName: "chemical-part-2-usec",
      objectives: steps.map((step) => ({ ...step, id: `${step.id}-usec` })),
    };
    tasks[id] = { ...task, factionName: "BEAR", normalizedName: "chemical-part-2-bear" };
    expect(driftOf(() => buildHideoutData(docs, quests, "fixtures"))).toEqual([
      "crafts/6002eec9cc73cd34ac64188a: quest chemical-part-2-bear is not in the quest data",
    ]);
    const both = buildQuestData(docs, "fixtures").quests;
    expect(buildHideoutData(docs, both, "fixtures").quests["chemical-part-2-bear"]).toBe(
      "Chemical - Part 2 (BEAR)",
    );
  });

  it("holds every item, trader and quest it names, and no others", async () => {
    const data = build((await captured()).docs);
    const levels = data.stations.flatMap((s) => s.levels);
    const items = Object.values(data.items);
    const named = [
      ...[ROUBLES, DOLLARS, EUROS],
      ...levels.flatMap((l) => [...l.items, ...l.cash].map((n) => n.item)),
      ...data.crafts.flatMap((c) => [c.makes.item, ...c.parts.map((p) => p.item)]),
    ];
    expect(Object.keys(data.items).sort()).toEqual([...new Set(named)].sort());
    const offers = items.flatMap((i) => i.offers);
    const traders = [
      ...levels.flatMap((l) => l.traders.map((t) => t.trader)),
      ...offers.map((o) => o.trader),
      ...items.flatMap((i) => (i.sell ? [i.sell.trader] : [])),
    ];
    expect(Object.keys(data.traders).sort()).toEqual([...new Set(traders)].sort());
    const quests = [...offers, ...data.crafts].flatMap((o) => (o.quest ? [o.quest] : []));
    expect(Object.keys(data.quests).sort()).toEqual([...new Set(quests)].sort());
  });

  it("finds each offer's price in a table made for its items", async () => {
    const { docs, items } = await captured();
    const data = build(docs);
    const { table } = extractPrices((id) => items[id], Object.keys(data.items));
    const keys = Object.values(data.items).flatMap((i) => i.offers.map((o) => o.priceKey));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((key) => !(table.trader[key]! > 0))).toEqual([]);
    expect(data.items[DOLLARS]!.offers).toMatchObject([{ trader: "skier", level: 1 }]);
    expect(data.items[CAMERA]!.offers).toMatchObject([{ quest: "informed-means-armed" }]);
  });

  it("names an item without the word upstream adds to a whole gun", async () => {
    const data = build((await captured()).docs);
    expect(data.items[AK74M]!.name).toBe("Kalashnikov AK-74M 5.45x39 assault rifle");
  });

  it("says where an item is sold: the flea from level 15 at least, and the best trader", async () => {
    const { docs, items } = await captured();
    const change = (fields: object) => {
      Object.assign(items[TOOLSET]!, fields);
      return build(docs).items[TOOLSET]!;
    };
    expect(change({ types: ["barter"], minLevelForFlea: 0 }).fleaLevel).toBe(15);
    expect(change({ minLevelForFlea: 25 }).fleaLevel).toBe(25);
    expect(change({ minLevelForFlea: null }).fleaLevel).toBe(15);
    expect(change({ types: ["barter", "noFlea"] }).fleaLevel).toBeNull();
    const [first, second] = ["54cb50c76803fa8b248b4571", "54cb57776803fa99248b456e"];
    const sell = (...prices: [string, number][]) =>
      change({ sellToTrader: prices.map(([trader, priceRUB]) => ({ trader, priceRUB })) }).sell;
    expect(sell([first, 10], [second, 20])).toEqual({ trader: "therapist", priceRUB: 20 });
    expect(sell([first, 20], [second, 20])).toEqual({ trader: "prapor", priceRUB: 20 });
    expect(sell([first, 0])).toBeNull();
    expect(sell()).toBeNull();
  });

  it("lists an offer sent twice once, and gives an item without a wiki page no link", async () => {
    const { docs, items } = await captured();
    const offers = items[DOLLARS]!.buyFromTrader as unknown[];
    offers.push(offers[0]);
    items[DOLLARS]!.wikiLink = null;
    expect(build(docs).items[DOLLARS]).toMatchObject({ wiki: "", offers: [{ level: 1 }] });
  });

  it("is byte-identical across runs", async () => {
    const run = async () => JSON.stringify(build((await captured()).docs));
    expect(await run()).toBe(await run());
  });
});

describe("what upstream can change without stopping a release", () => {
  it("is a bonus without words, which is left out", async () => {
    const { docs, station } = await captured();
    const warnings: string[] = [];
    const run = () => buildHideoutData(docs, quests, "fixtures", (text) => warnings.push(text));
    run();
    expect(warnings).toEqual([]);
    const level = station("stash").levels[0]!;
    level.bonuses.push({ type: "TeleportToLabs", value: 1 });
    expect(stationIn(run(), "stash").levels[0]!.gives).not.toContain("");
    expect(stationIn(build(docs), "stash").levels[0]!.gives).not.toContain("");
    expect(warnings).toEqual([`hideout/${level.id}: no words for bonus TeleportToLabs`]);
  });
});

describe("buildHideoutData strictness", () => {
  it("names each document of the wrong shape", async () => {
    const problems = await problemsAfter(({ docs }) => {
      Object.assign(docs, { hideout: [], crafts: {} });
    });
    expect(problems).toEqual(["crafts: expected an array", "hideout: expected an id-keyed object"]);
  });

  it("names every id that leads nowhere", async () => {
    const problems = await problemsAfter(({ station, craft }) => {
      const level = station("gym").levels[0]!;
      level.itemRequirements[0]!.item = "gone";
      level.stationLevelRequirements[0]!.station = "gone";
      station("library").levels[0]!.traderRequirements = [
        { requirementType: "level", compareMethod: ">=", trader: "gone", value: 2 },
      ];
      Object.assign(craft("5d5589c1f934db045e6c5492"), { station: "gone" });
      craft("6002eec9cc73cd34ac64188a").taskUnlock = "gone";
      craft("5dd11303b78bb413d5133f79").productItem = { item: "gone", count: 1, attributes: {} };
    });
    expect(problems).toEqual([
      "crafts/5d5589c1f934db045e6c5492: station gone is not in the hideout document",
      "crafts/5dd11303b78bb413d5133f79: item gone is not in the items document",
      "crafts/6002eec9cc73cd34ac64188a: taskUnlock gone is not in the tasks document",
      expect.stringMatching(/^hideout\/.*-1: trader gone is not in the traders document$/),
      expect.stringMatching(/^hideout\/.*-1: item gone is not in the items document$/),
      expect.stringMatching(/^hideout\/.*-1: station gone is not in the hideout document$/),
    ]);
  });

  it("names an offer, or a buyer, that leads nowhere", async () => {
    const problems = await problemsAfter(({ items }) => {
      (items[DOLLARS]!.buyFromTrader as Record<string, unknown>[])[0]!.taskUnlock = "gone";
      items[TOOLSET]!.sellToTrader = [{ trader: "gone", priceRUB: 10 }];
    });
    expect(problems).toEqual([
      `items/${DOLLARS}: buyFromTrader[0]: taskUnlock gone is not in the tasks document`,
      `items/${TOOLSET}: trader gone is not in the traders document`,
    ]);
  });

  it("fails on an item, or an offer of one, that can't be read", async () => {
    const problems = await problemsAfter(({ items }) => {
      delete items[TOOLSET]!.basePrice;
      (items[DOLLARS]!.buyFromTrader as Record<string, unknown>[])[0]!.minTraderLevel = null;
    });
    expect(problems).toEqual([
      expect.stringMatching(new RegExp(`^items/${DOLLARS}: buyFromTrader\\[0\\]: .*level`, "i")),
      expect.stringMatching(new RegExp(`^items/${TOOLSET}: basePrice: `)),
    ]);
  });

  it("fails once for a station that can't be read, however many need it", async () => {
    const problems = await problemsAfter(({ station }) => {
      delete (station("security") as Record<string, unknown>).imageLink;
    });
    expect(problems).toEqual([expect.stringMatching(/^hideout\/.*: imageLink: /)]);
  });

  it("fails on a station that is no record at all", async () => {
    const problems = await problemsAfter(({ docs }) => {
      (docs.hideout as Record<string, unknown>)["nothing"] = null;
    });
    expect(problems).toEqual([expect.stringMatching(/^hideout\/nothing: /)]);
  });

  it.each(["stash", "intelligence-center", "christmas-tree", "bitcoin-farm", "defective-wall"])(
    "fails without the %s, which the site has a rule for",
    async (slug) => {
      const problems = await problemsAfter(({ station }) => {
        station(slug).normalizedName = "renamed";
      });
      expect(problems).toContain(`hideout: no station has the slug ${slug}`);
    },
  );

  it("fails on two offers under one key that disagree on price", async () => {
    const problems = await problemsAfter(({ items }) => {
      const offers = items[DOLLARS]!.buyFromTrader as Record<string, unknown>[];
      offers.push({ ...offers[0], priceRUB: 1 });
    });
    expect(problems).toEqual([expect.stringMatching(/^prices: trader offers under key .* price$/)]);
  });

  it.each(["constructionTime", "itemRequirements", "stationLevelRequirements", "bonuses"])(
    "fails on a level without %s",
    async (field) => {
      const problems = await problemsAfter(({ station }) => {
        delete (station("gym").levels[0] as unknown as Record<string, unknown>)[field];
      });
      expect(problems[0]).toMatch(new RegExp(`^hideout/.*levels\\.0\\.${field}: `));
    },
  );

  it("fails on a craft without a time, editions or parts", async () => {
    const problems = await problemsAfter(({ craft }) => {
      delete craft("5d5589c1f934db045e6c5492").duration;
      delete craft("5dd11303b78bb413d5133f79").gameEditions;
      craft("6002eec9cc73cd34ac64188a").requiredItems = [];
    });
    expect(problems).toHaveLength(3);
    expect(problems.join("\n")).toMatch(/takes nothing[^]*duration: [^]*gameEditions: /);
  });

  it("fails on a need that does not say whether it must be found in raid", async () => {
    const problems = await problemsAfter(({ station }) => {
      station("gym").levels[0]!.itemRequirements[0]!.attributes = {};
    });
    expect(problems[0]).toMatch(/itemRequirements\.0\.attributes\.foundInRaid/);
  });

  it("fails on levels that do not count up from 1, and on ones no station has", async () => {
    const problems = await problemsAfter(({ station, craft }) => {
      station("vents").levels[1]!.level = 3;
      station("gym").levels[0]!.stationLevelRequirements = [
        { station: station("library").id, level: 2 },
      ];
      craft("5d5589c1f934db045e6c5492").level = 4;
    });
    expect(problems).toEqual([
      "crafts/5d5589c1f934db045e6c5492: water-collector has no level 4",
      expect.stringMatching(/^hideout\/.*: levels 1, 3, 3, expected 1 to 3$/),
      expect.stringMatching(/^hideout\/.*: library has no level 2$/),
    ]);
  });

  it("fails on two stations with one slug, and two needs or levels with one id", async () => {
    const problems = await problemsAfter(({ station }) => {
      station("library").normalizedName = "gym";
      const [first, second] = station("vents").levels;
      second!.id = first!.id;
      const [need, other] = station("heating").levels[0]!.itemRequirements;
      other!.id = need!.id;
    });
    expect(problems).toHaveLength(3);
    expect(problems.join("\n")).toContain("another station shares its slug");
    expect(problems.filter((p) => p.endsWith("is used twice"))).toHaveLength(2);
  });

  it("fails on text that is still a translation key", async () => {
    const problems = await problemsAfter(({ items, station }) => {
      station("gym").name = "hideout_area_23_name";
      items[TOOLSET]!.name = `${TOOLSET} Name`;
    });
    expect(problems).toHaveLength(2);
    expect(problems.every((p) => p.includes("still its translation key"))).toBe(true);
  });

  it("fails when no item carries a timestamp", async () => {
    const problems = await problemsAfter(({ items }) => {
      for (const item of Object.values(items)) delete item.updated;
    });
    expect(problems).toEqual(["items: no item carries an `updated` timestamp"]);
  });
});

describe("buildHideoutData from upstream", () => {
  const upstream = async (change: (raw: Captured) => void) => {
    const raw = await captured();
    change(raw);
    return driftOf(() => buildHideoutData(raw.docs, quests, "upstream"));
  };
  const shortOf = (problems: readonly string[]) =>
    problems.flatMap((p) => /^floors: (\w+) /.exec(p)?.[1] ?? []);

  it("holds the counts to their floors", async () => {
    // The captures hold every station, and a fifth of the crafts.
    const short = shortOf(await upstream(() => undefined));
    expect(short).toContain("crafts");
    expect(short).not.toContain("stations");
    expect(short.every((what) => what in HIDEOUT_FLOORS)).toBe(true);
  });

  it("counts apart what one renamed field would empty", async () => {
    const levels = ({ stations }: Captured) => Object.values(stations).flatMap((s) => s.levels);
    const needs = (raw: Captured) => levels(raw).flatMap((l) => l.itemRequirements);
    const cases: [string, (raw: Captured) => void][] = [
      ["foundInRaid", (raw) => needs(raw).forEach((n) => (n.attributes = { foundInRaid: false }))],
      ["traderNeeds", (raw) => levels(raw).forEach((l) => (l.traderRequirements = []))],
      ["gives", (raw) => levels(raw).forEach((l) => (l.bonuses = []))],
      ["sells", ({ items }) => Object.values(items).forEach((i) => (i.sellToTrader = []))],
      ["worth", ({ items }) => Object.values(items).forEach((i) => (i.basePrice = 0))],
      ["neverOnFlea", ({ items }) => Object.values(items).forEach((i) => (i.types = ["barter"]))],
    ];
    for (const [what, change] of cases) expect(shortOf(await upstream(change))).toContain(what);
  });
});
