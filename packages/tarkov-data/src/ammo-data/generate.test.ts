import { describe, expect, it } from "vitest";
import { fixtureClient } from "../__fixtures__/client.js";
import { buildBuilderSnapshot } from "../snapshot/generate.js";
import { SnapshotDriftError } from "../snapshot/records.js";
import { buildAmmoData, fetchAmmoDocuments } from "./generate.js";
import { AMMO_FLOORS } from "./limits.js";
import { opensToProfile } from "./rounds.js";
import type { AmmoDocuments } from "./read.js";

const M855 = "54527a984bdc2d4e668b4567";
const M855A1 = "54527ac44bdc2d36668b4567";
const PS = "5656d7c34bdc2d9d198b4587";
const FLARE = "62389be94d5d474bf712e709";
const KITE = "590c5a7286f7747884343aea";
const PACA = "5648a7494bdc2d9d488b4583";
const DRD = "62a09d79de7ac81993580530";
const AVS = "544a5caa4bdc2d1a388b4568";
const HEXGRID = "5fd4c474dd870108a754b241"; // takes plates, has no soft armor
const ELAPHROS = "656fb0bd7c2d57afe200c0dc";
const SAPI_3 = "655746010177119f4a097ff7";
const ESAPI_4 = "64afdcb83efdfea28601d041";
const PM = "5448bd6b4bdc2dfc2f8b4569";
const M4A1 = "5447a9cd4bdc2dbd208b4567";
const ROCKET = "67446fdd752be02c220f27b3"; // the RShG-2's, published without properties
const WORKBENCH = "5d484fda654e7600681d9315";

interface RawItem {
  id: string;
  shortName: string;
  name: string;
  lastLowPrice: unknown;
  avg24hPrice: unknown;
  types: string[];
  properties: Record<string, unknown> & { armorSlots?: Record<string, unknown>[] };
  buyFromTrader: Record<string, unknown>[];
}
interface RawTrade {
  id: string;
  level?: unknown;
  minTraderLevel?: unknown;
  taskUnlock?: unknown;
  trader?: unknown;
  station?: unknown;
  requiredItems: { item: string; count: number; attributes: Record<string, unknown> }[];
  offeredItem: { item: unknown };
  productItem: { item: unknown; count: number };
}

/** The captured documents, and typed ways into them for tests that change one. */
async function captured() {
  const docs = await fetchAmmoDocuments(fixtureClient());
  const items = docs.items.items as Record<string, RawItem>;
  const crafts = docs.crafts as RawTrade[];
  const barters = docs.barters as RawTrade[];
  return {
    docs,
    items,
    item: (id: string) => items[id]!,
    craftOf: (id: string) => crafts.find((c) => c.productItem.item === id)!,
    barterOf: (id: string) => barters.find((b) => b.offeredItem.item === id)!,
    slot: (id: string, nameId: string) =>
      items[id]!.properties.armorSlots!.find(
        (s) => String(s.nameId).toLowerCase() === nameId.toLowerCase(),
      )!,
  };
}

const build = (docs: AmmoDocuments) => buildAmmoData(docs, "fixtures");

function driftOf(run: () => unknown): readonly string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof SnapshotDriftError) return error.problems;
    throw error;
  }
  throw new Error("expected a SnapshotDriftError");
}

describe("buildAmmoData over the captured documents", () => {
  it("holds every round but the signal flares, with upstream's own figures", async () => {
    const { docs, items } = await captured();
    const data = build(docs);
    expect(data).toMatchObject({ schema: 1, source: "fixtures" });
    const ammo = Object.values(items)
      .filter((i) => i.properties?.propertiesType === "ItemPropertiesAmmo")
      .map((i) => i.id);
    expect(ammo).toContain(FLARE);
    expect(data.rounds.map((r) => r.id)).toEqual(ammo.filter((id) => id !== FLARE).sort());
    const count = (caliber: string) => data.rounds.filter((r) => r.caliber === caliber).length;
    expect(count("Caliber556x45NATO")).toBe(11);
    expect(count("Caliber762x39")).toBe(9);
    expect(count("Caliber12g")).toBe(17);
    expect(data.rounds.find((r) => r.id === M855A1)).toMatchObject({
      shortName: "M855A1",
      name: "5.56x45mm M855A1",
      kind: "bullet",
      damage: 49,
      penetration: 44,
      armorDamage: 47,
      projectiles: 1,
      fragmentation: 0.44,
      recoil: 0.05,
      accuracy: -0.05,
      speed: 945,
      lightBleed: 0,
      heavyBleed: 0,
    });
  });

  it("lists each way to get a round, with what it takes and what that costs", async () => {
    const data = build((await captured()).docs);
    const sources = (id: string) => data.rounds.find((r) => r.id === id)!.sources;
    expect(sources(M855)).toEqual([
      {
        kind: "cash",
        seller: "peacekeeper",
        level: 3,
        quest: null,
        priceRUB: 357,
        gives: 1,
        needs: null,
      },
    ]);
    expect(sources(M855A1)).toEqual([
      // GP coins have no price anywhere, so the trade has none.
      {
        kind: "barter",
        seller: "ref",
        level: 4,
        quest: null,
        priceRUB: null,
        gives: 50,
        needs: "about 25 GP",
      },
      // M855 is priced at Peacekeeper's 357, and the powders, which nobody sells, at the flea's
      // daily average of 16,938 and 53,227: (180 × 357 + 16,938 + 53,227) / 90.
      {
        kind: "craft",
        seller: "Workbench",
        level: 3,
        quest: {
          id: "60e71ce009d7c801eb0c0ec6",
          name: "Special Equipment",
          normalizedName: "special-equipment",
        },
        priceRUB: 1494,
        gives: 90,
        needs: "180x M855, Kite, Eagle",
      },
    ]);
    expect(sources(PS)[0]).toMatchObject({
      kind: "cash",
      seller: "prapor",
      level: 3,
      quest: { name: "The Punisher - Part 3", normalizedName: "the-punisher-part-3" },
      priceRUB: 327,
    });
  });

  it("does not count the flea market as a source of a round", async () => {
    const { docs, item } = await captured();
    item(M855).types = ["ammo"];
    const round = build(docs).rounds.find((r) => r.id === M855)!;
    expect(round.sources.map((s) => s.kind)).toEqual(["cash"]);
  });

  it("values an item at the cheaper of its trader and average flea prices, and never at a banned flea's", async () => {
    const { docs, item } = await captured();
    const craftPrice = () =>
      build(docs)
        .rounds.find((r) => r.id === M855A1)!
        .sources.find((s) => s.kind === "craft")!.priceRUB;
    item(KITE).buyFromTrader = [{ priceRUB: 6000 }, { priceRUB: 9000 }];
    expect(craftPrice()).toBe(1372);
    // One cheap listing does not set the price, unless there is no average.
    item(KITE).lastLowPrice = 1500;
    expect(craftPrice()).toBe(1372);
    item(KITE).avg24hPrice = null;
    expect(craftPrice()).toBe(1322);
    item(KITE).types.push("noFlea");
    expect(craftPrice()).toBe(1372);
    item(KITE).buyFromTrader = [];
    expect(craftPrice()).toBeNull();
  });

  it("reads a price of 0 as no price", async () => {
    const { docs, item } = await captured();
    const price = (id: string, kind: string) =>
      build(docs)
        .rounds.find((r) => r.id === id)!
        .sources.find((s) => s.kind === kind)!.priceRUB;
    item(KITE).buyFromTrader = [{ priceRUB: 0 }, { priceRUB: 6000 }];
    expect(price(M855A1, "craft")).toBe(1372);
    item(KITE).buyFromTrader = [{ priceRUB: 0 }];
    item(KITE).avg24hPrice = 0;
    item(KITE).lastLowPrice = 1500;
    expect(price(M855A1, "craft")).toBe(1322);
    item(KITE).lastLowPrice = 0;
    expect(price(M855A1, "craft")).toBeNull();
    item(M855).buyFromTrader[0]!.priceRUB = 0;
    expect(price(M855, "cash")).toBeNull();
  });

  it("lists an offer that upstream sends twice once", async () => {
    const { docs, item } = await captured();
    const before = build(docs);
    item(M855).buyFromTrader.push({ ...item(M855).buyFromTrader[0] });
    expect(build(docs)).toEqual(before);
  });

  it("holds the vests that protect the chest, and every plate they take", async () => {
    const data = build((await captured()).docs);
    const vest = (id: string) => data.vests.find((v) => v.id === id)!;
    expect(vest(PACA)).toEqual({
      id: PACA,
      shortName: "PACA",
      name: "PACA Soft Armor",
      soft: {
        armorClass: 2,
        durability: 40,
        material: "Aramid",
        destructibility: 0.1875,
        bluntThroughput: 0.35,
      },
      plates: [],
    });
    expect(vest(DRD).soft!.armorClass).toBe(3);
    expect(vest(DRD).plates).toEqual([]);
    expect(vest(HEXGRID).soft).toBeNull();
    expect(vest(AVS).soft).not.toBeNull();
    expect(vest(AVS).plates).toEqual(expect.arrayContaining([ELAPHROS, SAPI_3, ESAPI_4]));
    expect(data.plates.map((p) => p.id)).toEqual(
      [...new Set(data.vests.flatMap((v) => v.plates))].sort(),
    );
    expect(data.plates.find((p) => p.id === SAPI_3)).toEqual({
      id: SAPI_3,
      shortName: "SAPI III+",
      name: expect.stringContaining("SAPI") as string,
      layer: {
        armorClass: 5,
        durability: 50,
        material: "Ceramic",
        destructibility: 0.6,
        bluntThroughput: 0.3,
      },
    });
  });

  it("lists vests that differ in nothing it holds once, and rigs that stop nothing not at all", async () => {
    const { docs, items, item } = await captured();
    const before = build(docs).vests;
    items["zz-same"] = { ...structuredClone(item(AVS)), id: "zz-same" };
    const other = { ...structuredClone(item(AVS)), id: "zz-other", shortName: "AVS 2" };
    items["zz-other"] = other;
    const bare = structuredClone(item(AVS));
    bare.id = "zz-bare";
    delete bare.properties.armorSlots;
    bare.properties.class = null;
    items["zz-bare"] = bare;
    const sides = structuredClone(item(PACA));
    sides.id = "zz-sides";
    sides.properties.armorSlots = [{ nameId: "Groin" }];
    items["zz-sides"] = sides;
    expect(build(docs).vests.map((v) => v.id)).toEqual([...before.map((v) => v.id), "zz-other"]);
  });

  it("gives each gun the caliber of the rounds it takes", async () => {
    const { docs, items, item } = await captured();
    const guns = () => build(docs).guns;
    expect(guns().find((g) => g.id === M4A1)).toEqual({
      id: M4A1,
      shortName: "M4A1",
      name: expect.stringContaining("M4A1") as string,
      caliber: "Caliber556x45NATO",
    });
    // Upstream files the PP-9 Klin under a caliber no round has, and lists 9x18 rounds for it.
    item(PM).properties.caliber = "Caliber9x18PMM";
    expect(guns().find((g) => g.id === PM)!.caliber).toBe("Caliber9x18PM");
    // A gun whose ammo upstream publishes no figures for (the RShG-2) has nothing to show.
    items[ROCKET] = { id: ROCKET, types: ["ammo", "noFlea"], properties: null } as never;
    item(PM).properties.defaultAmmo = ROCKET;
    expect(guns().some((g) => g.id === PM)).toBe(false);
  });

  it("names no quest behind a trader's round that a profile cannot mark done", async () => {
    const { docs } = await captured();
    const quests = build(docs)
      .rounds.flatMap((r) => r.sources)
      .flatMap((s) => (opensToProfile(s) && s.quest !== null ? [s.quest.normalizedName] : []));
    expect(quests).toContain("the-punisher-part-3");
    const { snapshot } = buildBuilderSnapshot(docs, "fixtures");
    expect(snapshot.tasks.map((t) => t.normalizedName)).toEqual(expect.arrayContaining(quests));
  });

  it("is byte-identical across runs", async () => {
    const run = async () => JSON.stringify(build((await captured()).docs));
    expect(await run()).toBe(await run());
  });
});

describe("buildAmmoData on drift", () => {
  it("names each document of the wrong shape", () => {
    expect(
      driftOf(() =>
        build({
          items: null,
          tasks: {},
          traders: [],
          barters: {},
          crafts: {},
          hideout: [],
        } as never),
      ),
    ).toEqual([
      "barters: expected an array",
      "crafts: expected an array",
      "hideout: expected an id-keyed object",
      "items: expected `items` map",
      "tasks: expected `tasks` map",
      "traders: expected an id-keyed object",
    ]);
  });

  it("names every record it cannot read, in one error", async () => {
    const { docs, item, craftOf, barterOf, slot } = await captured();
    item(M855).properties.penetrationPower = "31";
    item(PACA).properties.armorSlots = undefined;
    slot(DRD, "soft_armor_front").class = "3";
    slot(AVS, "front_plate").allowedPlates = null;
    item(SAPI_3).properties.durability = null;
    item(M4A1).properties.defaultAmmo = 5;
    craftOf(M855A1).level = "3";
    barterOf(M855A1).minTraderLevel = "4";
    item(KITE).lastLowPrice = undefined;
    const problems = driftOf(() => build(docs)).join("\n");
    expect(problems).toContain(`items/${M855}: properties.penetrationPower: Invalid input`);
    expect(problems).toContain(`items/${PACA}: properties.armorSlots`);
    expect(problems).toContain(`items/${DRD}: soft_armor_front: class: Invalid input`);
    expect(problems).toContain(`items/${AVS}: front_plate: allowedPlates: Invalid input`);
    expect(problems).toContain(`items/${SAPI_3}: properties.durability: Invalid input`);
    expect(problems).toContain(`items/${M4A1}: properties.defaultAmmo: Invalid input`);
    expect(problems).toMatch(/crafts\[\d+\]: level: Invalid input/);
    expect(problems).toMatch(/barters\[\d+\]: minTraderLevel: Invalid input/);
  });

  it("names every id that leads nowhere", async () => {
    const { docs, items, item, craftOf, barterOf, slot } = await captured();
    item(M855).buyFromTrader[0]!.trader = "no-trader";
    item(PS).buyFromTrader[0]!.taskUnlock = "no-quest";
    craftOf(M855A1).taskUnlock = "no-craft-quest";
    craftOf(M855A1).requiredItems[0]!.item = "no-item";
    barterOf(M855A1).trader = "no-barter-trader";
    slot(PACA, "soft_armor_front").armorMaterial = "Unobtainium";
    (slot(AVS, "front_plate").allowedPlates as string[]).push("no-plate");
    item(SAPI_3).properties.material = "Nothing";
    delete items["5736026a245977644601dc61"]; // what the TT-33 fires by default
    expect(driftOf(() => build(docs))).toEqual(
      [
        `barters/${barterOf(M855A1).id}: trader no-barter-trader is not in the traders document`,
        `crafts/${craftOf(M855A1).id}: required item no-item is not in the items document`,
        `crafts/${craftOf(M855A1).id}: taskUnlock no-craft-quest is not in the tasks document`,
        `items/${AVS}: front_plate: takes no-plate, which is not in the items document`,
        `items/${M855}: buyFromTrader[0]: trader no-trader is not in the traders document`,
        `items/${PACA}: soft_armor_front: material Unobtainium is not in armorMaterials`,
        `items/${PS}: buyFromTrader[0]: taskUnlock no-quest is not in the tasks document`,
        "items/5b3b713c5acfc4330140bd8d: defaultAmmo 5736026a245977644601dc61 is not in the items document",
        `items/${SAPI_3}: material Nothing is not in armorMaterials`,
      ].sort(),
    );
  });

  it("fails on every layer when the document has no materials", async () => {
    const { docs } = await captured();
    delete docs.items.armorMaterials;
    const problems = driftOf(() => build(docs));
    expect(problems).toContain(`items/${SAPI_3}: material Ceramic is not in armorMaterials`);
    expect(problems.every((p) => p.endsWith("is not in armorMaterials"))).toBe(true);
  });

  it("fails on a station that is missing, unreadable or unnamed", async () => {
    const problemsWith = async (station: unknown) => {
      const { docs } = await captured();
      return driftOf(() => build({ ...docs, hideout: { [WORKBENCH]: station } })).filter(
        (p) => !p.startsWith("crafts/"),
      );
    };
    expect(await problemsWith({ name: 5 })).toEqual([
      expect.stringContaining(`hideout/${WORKBENCH}: name: Invalid input`),
    ]);
    expect(await problemsWith({ name: "hideout_area_10_name" })).toEqual([
      `hideout/${WORKBENCH}: name is still its translation key; the _en document did not apply`,
    ]);
    const { docs, craftOf } = await captured();
    craftOf(M855A1).station = "no-station";
    expect(driftOf(() => build(docs))).toEqual([
      `crafts/${craftOf(M855A1).id}: station no-station is not in the hideout document`,
    ]);
  });

  it("fails on ingredients it cannot read or name", async () => {
    const { docs, item } = await captured();
    item(KITE).lastLowPrice = undefined;
    item("5d6fc78386f77449d825f9dc").shortName = "5d6fc78386f77449d825f9dc ShortName";
    expect(driftOf(() => build(docs))).toEqual([
      expect.stringContaining(`items/${KITE}: lastLowPrice: Invalid input`),
      "items/5d6fc78386f77449d825f9dc: shortName is still its translation key; the _en document did not apply",
    ]);
  });

  it("fails on ammo without properties, unless it is a box of it or the RShG-2's rocket", async () => {
    const { docs, items, item } = await captured();
    items[ROCKET] = { id: ROCKET, types: ["ammo", "noFlea"], properties: null } as never;
    items["zz-box"] = { id: "zz-box", types: ["ammo", "ammoBox"], properties: null } as never;
    expect(() => build(docs)).not.toThrow();
    item(M855).properties = null as never;
    delete (item(PS) as { properties?: unknown }).properties;
    const problems = driftOf(() => build(docs));
    expect(problems).toContain(`items/${M855}: is ammo and has no properties`);
    expect(problems).toContain(`items/${PS}: is ammo and has no properties`);
  });

  it("fails on a quest without a name, when a round needs it", async () => {
    const { docs, item, craftOf } = await captured();
    const tasks = docs.tasks.tasks as Record<string, { name: string; normalizedName: string }>;
    const gate = item(PS).buyFromTrader[0]!.taskUnlock as string;
    const craftGate = craftOf(M855A1).taskUnlock as string;
    tasks[gate]!.name = "";
    tasks[craftGate]!.normalizedName = "";
    const unread = Object.keys(tasks).find((id) => tasks[id]!.normalizedName === "setup")!;
    tasks[unread]!.name = "";
    expect(driftOf(() => build(docs))).toEqual(
      [`tasks/${gate}: name is empty`, `tasks/${craftGate}: normalizedName is empty`].sort(),
    );
  });

  it("fails on names that are still translation keys", async () => {
    const { docs, item } = await captured();
    for (const id of [M855, AVS, SAPI_3, M4A1]) item(id).name = `${id} Name`;
    expect(driftOf(() => build(docs))).toEqual(
      [M855, AVS, SAPI_3, M4A1]
        .sort()
        .map(
          (id) => `items/${id}: name is still its translation key; the _en document did not apply`,
        ),
    );
  });

  it("fails on two copies of one offer at different prices, and on an offer without a level", async () => {
    const { docs, item } = await captured();
    const [offer] = item(M855).buyFromTrader;
    item(M855).buyFromTrader.push({ ...offer, priceRUB: 1 });
    item(PS).buyFromTrader[0]!.minTraderLevel = null;
    expect(driftOf(() => build(docs))).toEqual([
      `items/${PS}: buyFromTrader[0]: minTraderLevel is not a number`,
      expect.stringMatching(
        new RegExp(`^prices: trader offers under key ${M855}.* disagree on price$`),
      ),
    ]);
  });

  it("fails on a rig with an armor class and no armor slots", async () => {
    const { docs, item } = await captured();
    delete item(AVS).properties.armorSlots;
    item(AVS).properties.class = 4;
    expect(driftOf(() => build(docs))).toEqual([
      `items/${AVS}: has an armor class and no properties.armorSlots`,
    ]);
  });

  it("fails on an armor slot it cannot tell apart", async () => {
    const { docs, slot } = await captured();
    delete slot(AVS, "front_plate").nameId;
    expect(driftOf(() => build(docs))).toEqual([
      expect.stringMatching(
        new RegExp(`^items/${AVS}: properties.armorSlots.\\d+.nameId: Invalid`),
      ),
    ]);
  });

  it("fails when no item carries a timestamp", async () => {
    const { docs, items } = await captured();
    for (const item of Object.values(items)) delete (item as { updated?: unknown }).updated;
    expect(driftOf(() => build(docs))).toEqual(["items: no item carries an `updated` timestamp"]);
  });

  it("does not read what it leaves out", async () => {
    const { docs, items, item } = await captured();
    items["zz-null"] = null as never;
    item(FLARE).properties.damage = "none";
    item(FLARE).buyFromTrader[0]!.trader = "no-trader";
    docs.barters.push({ id: "unrelated", offeredItem: { item: FLARE } });
    docs.crafts.push({ id: "unrelated", productItem: { item: KITE } });
    (docs.hideout as Record<string, unknown>)["unrelated"] = null;
    expect(() => build(docs)).not.toThrow();
  });

  it("holds an upstream build to its floors, which rows that vanish fall below", async () => {
    const { docs } = await captured();
    const problems = driftOf(() => buildAmmoData(docs, "upstream"));
    // The captures hold every plate the AVS takes, and little of anything else.
    expect(problems.map((p) => p.replace(/^floors: (\w+) .*$/, "$1"))).toEqual(
      Object.keys(AMMO_FLOORS)
        .filter((what) => what !== "plates")
        .sort(),
    );
  });

  it("counts apart what one renamed field would empty", async () => {
    const countsAfter = async (change: (c: Awaited<ReturnType<typeof captured>>) => void) => {
      const c = await captured();
      change(c);
      const lines = driftOf(() => buildAmmoData(c.docs, "upstream"));
      return Object.fromEntries(
        lines.map((line): [string, number] => {
          const [, what, count] = /^floors: (\w+) (\d+),/.exec(line)!;
          return [what!, Number(count)];
        }),
      );
    };
    const clean = await countsAfter(() => {});
    for (const what of ["traderQuests", "craftQuests", "pricedCrafts", "rigs", "bodyArmor"]) {
      expect(clean[what], what).toBeGreaterThan(0);
    }
    expect(
      await countsAfter(({ docs }) => {
        for (const craft of docs.crafts as RawTrade[]) delete craft.taskUnlock;
      }),
    ).toEqual({ ...clean, craftQuests: 0 });
    expect(
      await countsAfter(({ items }) => {
        for (const { buyFromTrader } of Object.values(items))
          for (const offer of buyFromTrader ?? []) delete offer.taskUnlock;
      }),
    ).toEqual({ ...clean, traderQuests: 0 });
    const withoutRigs = await countsAfter(({ items }) => {
      for (const { properties } of Object.values(items))
        if (properties?.propertiesType === "ItemPropertiesChestRig")
          properties.propertiesType = "X";
    });
    expect(withoutRigs).toMatchObject({ rigs: 0, bodyArmor: clean.bodyArmor });
    const unpriced = await countsAfter(({ docs }) => {
      for (const craft of docs.crafts as RawTrade[])
        for (const { item } of craft.requiredItems)
          Object.assign((docs.items.items as Record<string, RawItem>)[item] ?? {}, {
            avg24hPrice: null,
            lastLowPrice: null,
            buyFromTrader: [],
          });
    });
    expect(unpriced).toMatchObject({ pricedCrafts: 0, craftSources: clean.craftSources });
  });
});
