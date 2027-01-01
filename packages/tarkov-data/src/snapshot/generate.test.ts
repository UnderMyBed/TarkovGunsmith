import { describe, expect, it } from "vitest";
import { fixtureClient } from "../__fixtures__/client.js";
import itemsCapture from "../__fixtures__/items-sample.json" with { type: "json" };
import legacyBuyFor from "../__fixtures__/legacy-buy-for.json" with { type: "json" };
import { buildBuilderSnapshot, fetchSnapshotDocuments, keptQuestProblems } from "./generate.js";
import { floorProblems, SnapshotDriftError, type SnapshotDocuments } from "./records.js";
import { snapshotPartCatalog, snapshotWeaponList } from "./views.js";
import { SELF_CONFLICTING_PRESETS, UPSTREAM_FLOORS } from "./limits.js";
import { COMPLETED_QUESTS_CAP } from "../build-schema.js";
import type { Barter } from "../queries/barters.js";
import type { ItemsDocument } from "../queries/documents.js";
import type { PriceTable } from "../prices/table.js";

const M4A1 = "5447a9cd4bdc2dbd208b4567";
const PM = "5448bd6b4bdc2dfc2f8b4569";
const SP81 = "620109578d82e67e7911abf2";
const TT_GOLD = "5b3b713c5acfc4330140bd8d";
const BARREL_10_3 = "55d35ee94bdc2d61338b4568";
const GRENADE = "5448be9a4bdc2dfd2f8b456a";
const SILENCER = "550aa4cd4bdc2dd8348b456c"; // the category
const FOREGRIP = "55818af64bdc2d5b648b4570"; // the category
const IRON_SIGHT = "55818ac54bdc2d5b648b456e"; // the category
const TACTICAL_DEVICE = "55818b164bdc2ddc698b456c"; // the category
const SCREW_NUTS = "57347c77245977448d35f6e2"; // the PM preset barter's input

const PM_DEFAULT = "58414967245977598f1ad391"; // the PM's default preset
const M4A1_CARBINE = "5af08cf886f774223c269184"; // the M4A1's default preset
const M4A1_SOPMOD = "5a8ae73886f7747b2e6e1416"; // lists the 10.3" barrel
const M4A1_2K17 = "5a32808386f774764a3226d9"; // lists it too
const docs = (): Promise<SnapshotDocuments> => fetchSnapshotDocuments(fixtureClient());
const M855A1 = "54527ac44bdc2d36668b4567"; // a cartridge: part-typed, in no weapon slot
const PS = "5656d7c34bdc2d9d198b4587"; // 7.62x39, sold by Prapor behind a quest
const PRAPOR = "54cb50c76803fa8b248b4571";
const WILCOX = "5c11046cd174af02a012e42b"; // PVS-7 Wilcox adapter: a helmet mount

/** A barter in the documents whose reward is a part the snapshot carries. */
function barterRewardingAPart(input: SnapshotDocuments): Barter {
  const { snapshot } = buildBuilderSnapshot(structuredClone(input), "fixtures");
  const partIds = new Set(snapshot.parts.map((p) => p.id));
  return (input.barters as Barter[]).find((b) => partIds.has(b.offeredItem.item))!;
}

/** A part in the documents with its own cash offer. */
function cashSeller(input: SnapshotDocuments): string {
  const { snapshot } = buildBuilderSnapshot(structuredClone(input), "fixtures");
  return snapshot.parts.find((p) =>
    snapshot.offers[p.id]!.some((o) => o.kind === "cash" && o.preset === undefined),
  )!.id;
}

type Mutable = Record<string, Record<string, unknown>>;

function driftOf(run: () => unknown): readonly string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof SnapshotDriftError) return error.problems;
    throw error;
  }
  throw new Error("expected a SnapshotDriftError");
}

describe("buildBuilderSnapshot over the captured documents", () => {
  it("records its source, schema and the newest upstream `updated` as dataAsOf", async () => {
    const { snapshot, prices } = buildBuilderSnapshot(await docs(), "fixtures");
    const newest = Object.values(
      itemsCapture.document.data.items as Record<string, { updated?: string }>,
    )
      .map((i) => i.updated ?? "")
      .sort()
      .at(-1);
    expect(snapshot).toMatchObject({ schema: 9, source: "fixtures", dataAsOf: newest });
    expect(prices).toMatchObject({ schema: 9, source: "fixtures", dataAsOf: newest });
  });

  it("keeps buildable weapons only, sorted by id", async () => {
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    const ids = snapshot.weapons.map((w) => w.id);
    expect(ids).toEqual([...ids].sort());
    expect(ids).toEqual(expect.arrayContaining([M4A1, PM]));
    expect(ids).not.toContain(SP81);
    for (const weapon of snapshot.weapons) expect(weapon).not.toHaveProperty("buyFor");
  });

  it("carries exactly the parts a weapon can reach, and their slots", async () => {
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    const partIds = new Set(snapshot.parts.map((p) => p.id));
    expect(partIds.has(BARREL_10_3)).toBe(true);
    for (const owner of Object.values(snapshot.slots)) {
      for (const slot of owner.slots) {
        for (const id of slot.allowedItemIds) expect(partIds.has(id)).toBe(true);
      }
    }
    expect(Object.keys(snapshot.slots)).toContain(M4A1);
    expect(Object.keys(snapshot.offers).sort()).toEqual(
      [...snapshot.weapons.map((w) => w.id), ...partIds].sort(),
    );
  });

  it("prices every weapon and part exactly as the resolver it replaced did", async () => {
    // legacy-buy-for.json is what main's `fetchOfferResolver` (at 2b8c53b, before the split
    // into unpriced offers plus a price table) returned for each of these items over these
    // same captures. Pinned values, so the split cannot drift by agreeing with itself.
    //
    // That resolver read the flea price as `avg24hPrice ?? lastLowPrice`; the price model now
    // reads `lastLowPrice` (#212). Pricing from a table with each tuple's first field set to
    // the old reading reproduces the old figures exactly, so the pin still checks the split.
    // The `unlisted` mark is new: it may appear only where the old resolver had no flea price.
    const { snapshot, prices } = buildBuilderSnapshot(await docs(), "fixtures");
    const oldReading: PriceTable = {
      trader: prices.prices.trader,
      items: Object.fromEntries(
        Object.entries(prices.prices.items).map(([id, [low, avg, count]]) => [
          id,
          [avg ?? low, avg, count] as const,
        ]),
      ),
    };
    const items = [
      ...snapshotWeaponList(snapshot, oldReading),
      ...snapshotPartCatalog(snapshot, oldReading),
    ];
    const pinned = new Set(Object.keys(legacyBuyFor));
    // Parts captured after that resolver was gone have nothing to be pinned to.
    const old = items.filter((i) => pinned.has(i.id));
    expect(old.map((i) => i.id).sort()).toEqual([...pinned].sort());
    for (const item of old) {
      const entries = (item.buyFor ?? []).map(({ unlisted, ...entry }) => {
        if (unlisted === true) expect(entry.priceRUB, item.id).toBeNull();
        return entry;
      });
      expect(entries, item.id).toEqual(legacyBuyFor[item.id as keyof typeof legacyBuyFor]);
    }
  });

  it("names barter inputs that are neither weapons nor parts", async () => {
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    expect(snapshot.ingredientNames[SCREW_NUTS]).toMatch(/nuts/i);
    expect(snapshot.ingredientNames).not.toHaveProperty(M4A1);
  });

  it("keeps the tasks that gate an offer or a trader's round, or lead to a Gunsmith quest, and every trader", async () => {
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    const gating = Object.values(snapshot.offers)
      .flat()
      .flatMap((o) => (o.kind !== "flea" && o.vendor.taskUnlock ? [o.vendor.taskUnlock] : []))
      .map((q) => q.normalizedName);
    expect([...new Set(gating)].sort()).toEqual([
      "gunsmith-master-part-1",
      "gunsmith-master-part-3",
      "gunsmith-master-part-7",
      "i-need-more-power",
      "night-sweep",
      "the-guide",
    ]);
    // "Eagle Eye" and "Setup" are captured too, and nothing reads them. Nor the quests that only
    // open the craft of a round, such as "Special Equipment".
    expect(snapshot.tasks.map((t) => [t.normalizedName, t.trader.normalizedName])).toEqual([
      ["gunsmith-m4a1-usec", "mechanic"],
      ...Array.from({ length: 9 }, (_, i) => [`gunsmith-master-part-${i + 1}`, "mechanic"]),
      ["i-need-more-power", "peacekeeper"],
      ["night-sweep", "skier"],
      ["the-guide", "peacekeeper"],
      ["the-punisher-part-3", "prapor"], // gates Prapor's PS
      ["worst-job-in-the-world", "peacekeeper"], // gates Peacekeeper's M386
    ]);
    expect(
      snapshot.tasks.filter((t) => t.factionName !== "Any").map((t) => [t.name, t.factionName]),
    ).toEqual([["Gunsmith - M4A1", "USEC"]]);
    expect(snapshot.traders.map((t) => t.normalizedName)).toEqual(
      expect.arrayContaining(["prapor", "ref", "fence"]),
    );
  });

  it("carries the Gunsmith quests for its guns, with the kinds of part they ask for", async () => {
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    // Parts 1 to 8 ask for guns the captures do not hold.
    expect(snapshot.gunsmith.quests).toEqual([
      {
        name: "Gunsmith - M4A1",
        normalizedName: "gunsmith-m4a1-usec",
        trader: "mechanic",
        faction: "USEC",
        minPlayerLevel: 26,
        traderLevels: [{ trader: "mechanic", level: 3 }],
        after: [],
        hiddenGate: false,
        builds: [
          {
            weaponId: M4A1,
            limits: [
              { stat: "durability", compare: ">=", value: 60 },
              { stat: "effectiveDistance", compare: ">=", value: 800 },
              { stat: "ergonomics", compare: ">=", value: 37 },
              { stat: "magazineCapacity", compare: ">=", value: 60 },
              { stat: "recoil", compare: "<=", value: 300 },
              { stat: "weight", compare: "<=", value: 3.8 },
            ],
            parts: [],
            partTypes: [SILENCER],
          },
        ],
      },
      {
        name: "Gunsmith Master - Part 9",
        normalizedName: "gunsmith-master-part-9",
        trader: "mechanic",
        faction: null,
        minPlayerLevel: 40,
        traderLevels: [],
        after: [{ quest: "gunsmith-master-part-8", active: false }],
        hiddenGate: false,
        builds: [
          {
            weaponId: M4A1,
            limits: [
              { stat: "durability", compare: ">=", value: 60 },
              { stat: "ergonomics", compare: ">=", value: 40 },
              { stat: "magazineCapacity", compare: ">=", value: 60 },
              { stat: "recoil", compare: "<=", value: 280 },
              { stat: "weight", compare: "<=", value: 5 },
            ],
            parts: [
              "57dbb57e2459774673234890",
              "5b2cfa535acfc432ff4db7a0",
              "5a1eaa87fcdbcb001865f75e",
            ],
            partTypes: [],
          },
        ],
      },
    ]);
    const silencers = snapshot.gunsmith.partTypes[SILENCER]!;
    expect(silencers.name).toBe("Silencer");
    expect(silencers.partIds).toContain("57dbb57e2459774673234890");
    expect(silencers.partIds).not.toContain(BARREL_10_3);
  });

  it("names its suppressors, foregrips, lights and iron sights, by upstream category", async () => {
    const input = await docs();
    const { snapshot } = buildBuilderSnapshot(input, "fixtures");
    const shortNames = (ids: readonly string[]) =>
      ids.map((id) => snapshot.parts.find((p) => p.id === id)!.shortName).sort();
    expect(shortNames(snapshot.kinds.suppressor)).toEqual(["Hybrid 46", "M4SD-K", "NT4", "NT4"]);
    expect(shortNames(snapshot.kinds.foregrip)).toEqual(["MK46K", "SE-5", "SE-5", "Shift"]);
    expect(shortNames(snapshot.kinds.light)).toEqual(["AN/PEQ-15", "X400U", "XC1"]);
    // Upstream types iron sights as scopes, so only the category tells them from a red dot.
    expect(shortNames(snapshot.kinds.ironSight)).toEqual([
      "416A5 RS",
      "CHandle",
      "KAC MRS",
      "MBUS FS",
      "MBUS RS",
      "MP7 RS",
      "PM RS",
    ]);
    // No quest has to ask for a kind, and the same parts are silencers to a quest and to a kind.
    expect(Object.keys(snapshot.gunsmith.partTypes)).toEqual([SILENCER]);
    expect(snapshot.kinds.suppressor).toEqual(snapshot.gunsmith.partTypes[SILENCER]!.partIds);
  });

  it("resolves each weapon's default ammo and keeps every stat the Builder shows", async () => {
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    const m4 = snapshot.weapons.find((w) => w.id === M4A1)!;
    expect(m4.velocity).toBe(0);
    expect(m4.properties).toMatchObject({
      centerOfImpact: 0.01,
      deviationCurve: 1.35,
      effectiveDistance: 500,
      sightingRange: 100,
      fireRate: 800,
    });
    expect(m4.defaultAmmo).toEqual({
      id: "54527a984bdc2d4e668b4567",
      shortName: "M855",
      initialSpeed: 922,
    });
    expect(m4.properties).not.toHaveProperty("defaultAmmo");
    // A part's top-level velocity, a percent, sits with its other modifiers.
    const barrel = snapshot.parts.find((p) => p.id === BARREL_10_3)!;
    expect(barrel.properties).toMatchObject({
      velocity: -11,
      centerOfImpact: 0.07,
      deviationMax: 22,
    });
    expect(barrel).not.toHaveProperty("velocity");
  });

  it("is byte-identical across runs", async () => {
    const a = buildBuilderSnapshot(await docs(), "fixtures");
    const b = buildBuilderSnapshot(await docs(), "fixtures");
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("names and prices a barter input that is part-typed but no weapon reaches", async () => {
    // The PVS-7 Wilcox adapter: a real ItemPropertiesWeaponMod with a flea price, mounted on
    // helmets, so no weapon slot reaches it and it is not among the snapshot's parts.
    const input = await docs();
    const barter = barterRewardingAPart(input);
    barter.requiredItems.push({ item: WILCOX, count: 2, attributes: {} });
    // A part the snapshot carries is named in the catalog, not here.
    barter.requiredItems.push({ item: BARREL_10_3, count: 1, attributes: {} });
    const { snapshot, prices } = buildBuilderSnapshot(input, "fixtures");
    expect(snapshot.parts.some((p) => p.id === WILCOX)).toBe(false);
    expect(snapshot.ingredientNames[WILCOX]).toBe("PVS-7 Wilcox Adapter");
    expect(snapshot.ingredientNames).not.toHaveProperty(BARREL_10_3);
    const part = snapshotPartCatalog(snapshot, prices.prices).find(
      (p) => p.id === barter.offeredItem.item,
    )!;
    const priced = part.buyFor!.find(
      (o) => o.vendor.__typename === "TraderBarter" && o.vendor.barterId === barter.id,
    )!;
    expect(priced.vendor).toMatchObject({ costUnavailableReason: null });
    expect(priced.priceRUB).toBeGreaterThan(0);
  });
});

describe("buildBuilderSnapshot on drift", () => {
  it("fails on documents of the wrong shape, naming each", () => {
    const problems = driftOf(() =>
      buildBuilderSnapshot(
        { items: null, tasks: {}, traders: [], barters: {} } as unknown as SnapshotDocuments,
        "upstream",
      ),
    );
    expect(problems).toEqual([
      "barters: expected an array",
      "items: expected `items` map",
      "tasks: expected `tasks` map",
      "traders: expected an id-keyed object",
    ]);
  });

  it("fails on a weapon or reachable part that no longer matches its schema, naming it", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    delete items[BARREL_10_3]!.conflictingSlotIds;
    (items[PM]!.properties as Record<string, unknown>).fireRate = "fast";
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems).toEqual([
      `items/${PM} (ItemPropertiesWeapon): properties.fireRate: Invalid input: expected number, received string`,
      `items/${BARREL_10_3} (ItemPropertiesBarrel): conflictingSlotIds: Invalid input: expected array, received undefined`,
      // Presets listing the broken part fail too, rather than seeding a build without it.
      `presets/${M4A1_2K17}: schema: ${BARREL_10_3}: conflictingSlotIds: Invalid input: expected array, received undefined`,
      `presets/${M4A1_SOPMOD}: schema: ${BARREL_10_3}: conflictingSlotIds: Invalid input: expected array, received undefined`,
    ]);
  });

  it("fails on a kind of part whose category is gone, from upstream only", async () => {
    const input = await docs();
    delete input.items.itemCategories![FOREGRIP];
    delete input.items.itemCategories![TACTICAL_DEVICE];
    delete input.items.itemCategories![IRON_SIGHT];
    expect(() => buildBuilderSnapshot(structuredClone(input), "fixtures")).not.toThrow();
    const problems = driftOf(() => buildBuilderSnapshot(input, "upstream"));
    expect(problems.filter((p) => p.startsWith("itemCategories/"))).toEqual([
      `itemCategories/${IRON_SIGHT}: not in the items document, and the ironSight kind is read from it`,
      `itemCategories/${FOREGRIP}: not in the items document, and the foregrip kind is read from it`,
      `itemCategories/${TACTICAL_DEVICE}: not in the items document, and the light kind is read from it`,
    ]);
  });

  it("leaves out the quest behind a round that only a trader the profile skips sells", async () => {
    const input = await docs();
    const ref = Object.entries(input.traders as Mutable).find(
      ([, t]) => t.normalizedName === "ref",
    )![0];
    const [offer] = (input.items.items as Mutable)[PS]!.buyFromTrader as { trader: string }[];
    offer!.trader = ref;
    const names = buildBuilderSnapshot(input, "fixtures").snapshot.tasks.map(
      (t) => t.normalizedName,
    );
    expect(names).not.toContain("the-punisher-part-3");
    expect(names).toContain("worst-job-in-the-world");
  });

  it("does not fail on records the Builder never reads", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    // A part-typed item no weapon reaches, and a special-slot weapon, both broken.
    delete items[M855A1]!.weight;
    (items[SP81]!.properties as Record<string, unknown>).fireRate = "fast";
    // A barter for something that is neither a weapon nor a part, broken.
    input.barters.push({ id: "unrelated", offeredItem: { item: GRENADE, count: 1 } });
    // Two disagreeing copies of a trader offer on an item no offer depends on.
    items[GRENADE]!.buyFromTrader = [
      { trader: PRAPOR, priceRUB: 1, currency: "RUB", minTraderLevel: 1, taskUnlock: null },
      { trader: PRAPOR, priceRUB: 2, currency: "RUB", minTraderLevel: 1, taskUnlock: null },
    ];
    // A preset of an item outside the snapshot, missing what a snapshot preset needs.
    items.otherPreset = {
      id: "otherPreset",
      properties: { propertiesType: "ItemPropertiesPreset", baseItem: GRENADE },
    };
    expect(() => buildBuilderSnapshot(input, "fixtures")).not.toThrow();
  });

  it("fails on a bad trader, task or barter, collecting all of them", async () => {
    const input = await docs();
    (input.traders as Record<string, unknown>).broken = null;
    const tasks = input.tasks.tasks as Mutable;
    tasks.lost = { id: "lost", name: "Lost", normalizedName: "lost", trader: "nobody" };
    tasks.nullTask = null as unknown as Record<string, unknown>;
    const [firstTask] = Object.keys(tasks);
    delete tasks[firstTask!]!.name;
    input.barters.push({ id: "bad-barter" });
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems).toEqual(
      expect.arrayContaining([
        "traders/broken: (record): Invalid input: expected object, received null",
        "tasks/lost: trader nobody is not in the traders document",
        "tasks/nullTask: trader undefined is not in the traders document",
        `tasks/${firstTask}: name: Invalid input: expected string, received undefined`,
      ]),
    );
    expect(problems.some((p) => p.startsWith("barters["))).toBe(true);
    expect(problems).toHaveLength(5);
  });

  it("fails on a cash offer it cannot gate, name or price", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const seller = cashSeller(input);
    const offers = items[seller]!.buyFromTrader as Record<string, unknown>[];
    const [first] = offers;
    offers.push(
      { ...first, trader: "nobody" },
      { ...first, taskUnlock: "no-such-task", priceRUB: 1 },
      { ...first, minTraderLevel: "2", priceRUB: 2 },
      { ...first, priceRUB: "cheap", currency: 5 },
      null as unknown as Record<string, unknown>,
      { ...first, taskUnlock: 7, priceRUB: 3 },
    );
    const at = `items/${seller}: buyFromTrader`;
    const n = offers.length;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `${at}[${n - 6}]: trader nobody is not in the traders document`,
      `${at}[${n - 5}]: taskUnlock no-such-task is not in the tasks document`,
      `${at}[${n - 4}]: minTraderLevel is not a number`,
      `${at}[${n - 3}]: currency is not a string`,
      `${at}[${n - 3}]: priceRUB is not a number`,
      `${at}[${n - 2}] is not an object`,
      `${at}[${n - 1}]: taskUnlock is not a string`,
    ]);
  });

  it("fails on a buyFromTrader that is not a list", async () => {
    const input = await docs();
    const seller = cashSeller(input);
    (input.items.items as Mutable)[seller]!.buyFromTrader = { oops: true };
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${seller}: buyFromTrader is not an array`,
    ]);
  });

  it("fails on a barter whose trader or quest gate does not resolve", async () => {
    const input = await docs();
    const barter = barterRewardingAPart(input);
    const copy = { ...barter, id: "copy", trader: "nobody" };
    const gated = { ...barter, id: "gated", taskUnlock: "no-such-task" };
    input.barters.push(copy, gated);
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      "barters/copy: trader nobody is not in the traders document",
      "barters/gated: taskUnlock no-such-task is not in the tasks document",
    ]);
  });

  it("fails on a barter input that is missing or unnamed", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const barter = barterRewardingAPart(input);
    barter.requiredItems.push({ item: "gone", count: 1, attributes: {} });
    delete items[SCREW_NUTS]!.name;
    barter.requiredItems.push({ item: SCREW_NUTS, count: 1, attributes: {} });
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual(
      expect.arrayContaining([
        `barters/${barter.id}: required item gone is not in the items document`,
        `barters/${barter.id}: required item ${SCREW_NUTS} has no name`,
      ]),
    );
  });

  it("fails on a part blocking a slot no item has", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    (items[BARREL_10_3]!.conflictingSlotIds as string[]).push("no-such-slot");
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${BARREL_10_3}: conflictingSlotIds names slot no-such-slot, which no item has`,
    ]);
  });

  it("fails on a weapon or part without an `updated` timestamp", async () => {
    const input = await docs();
    delete (input.items.items as Mutable)[BARREL_10_3]!.updated;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${BARREL_10_3}: no valid \`updated\` timestamp`,
    ]);
  });

  it("fails on a weapon or part missing a stat the Builder shows, naming each", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    delete (items[TT_GOLD]!.properties as Record<string, unknown>).centerOfImpact;
    delete items[PM]!.velocity;
    delete items[BARREL_10_3]!.velocity;
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems).toContain(
      `items/${TT_GOLD} (ItemPropertiesWeapon): properties.centerOfImpact: Invalid input: expected number, received undefined`,
    );
    expect(problems).toContain(
      `items/${PM} (ItemPropertiesWeapon): velocity: Invalid input: expected number, received undefined`,
    );
    expect(problems).toContain(
      `items/${BARREL_10_3} (ItemPropertiesBarrel): properties.velocity: Invalid input: expected number, received undefined`,
    );
  });

  it("fails on a default ammo it cannot resolve to a cartridge with a speed", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const m4Ammo = (items[M4A1]!.properties as { defaultAmmo: string }).defaultAmmo;
    const pmAmmo = (items[PM]!.properties as { defaultAmmo: string }).defaultAmmo;
    (items[M4A1]!.properties as Record<string, unknown>).defaultAmmo = "gone";
    (items[PM]!.properties as Record<string, unknown>).defaultAmmo = GRENADE;
    (items[TT_GOLD]!.properties as Record<string, unknown>).defaultAmmo = m4Ammo;
    (items[m4Ammo]!.properties as Record<string, unknown>).initialSpeed = 0;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${M4A1} (ItemPropertiesWeapon): defaultAmmo gone is not in the items document`,
      `items/${PM} (ItemPropertiesWeapon): defaultAmmo ${GRENADE} is ItemPropertiesGrenade, not ammo`,
      `items/${TT_GOLD} (ItemPropertiesWeapon): defaultAmmo ${m4Ammo}: initialSpeed: Too small: expected number to be >0`,
    ]);
    expect(pmAmmo).not.toBe(GRENADE);
  });

  it("fails on a default ammo whose name is still its translation key", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const ammo = (items[M4A1]!.properties as { defaultAmmo: string }).defaultAmmo;
    items[ammo]!.shortName = `${ammo} ShortName`;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${M4A1} (ItemPropertiesWeapon): defaultAmmo ${ammo}: shortName is still its translation key; the _en document did not apply`,
    ]);
  });

  it("gives a weapon no default ammo when upstream publishes it with no properties", async () => {
    // The RShG-2's rocket: `types` ammo, `properties: null`, so no speed to show.
    const input = await docs();
    const items = input.items.items as Mutable;
    const ammo = (items[M4A1]!.properties as { defaultAmmo: string }).defaultAmmo;
    items[ammo]!.properties = null;
    const { snapshot } = buildBuilderSnapshot(input, "fixtures");
    expect(snapshot.weapons.find((w) => w.id === M4A1)!.defaultAmmo).toBeNull();
  });

  it("fails on a default ammo with no properties that is not ammo", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    // A real part, emptied: no properties, and `types` without "ammo".
    items[BARREL_10_3]!.properties = null;
    (items[M4A1]!.properties as Record<string, unknown>).defaultAmmo = BARREL_10_3;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toContain(
      `items/${M4A1} (ItemPropertiesWeapon): defaultAmmo ${BARREL_10_3} has no properties and is not ammo`,
    );
  });

  it("fails on names that are still translation keys", async () => {
    // What a release built while `items_en` failed would see: the merge left every key.
    const input = await docs();
    const items = input.items.items as Mutable;
    items[M4A1]!.name = `${M4A1} Name`;
    items[BARREL_10_3]!.shortName = `${BARREL_10_3} ShortName`;
    items[SCREW_NUTS]!.name = `${SCREW_NUTS} Name`;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${M4A1}: name is still its translation key; the _en document did not apply`,
      `items/${BARREL_10_3}: shortName is still its translation key; the _en document did not apply`,
      `items/${SCREW_NUTS}: name is still its translation key; the _en document did not apply`,
    ]);
  });

  it("fails on the untranslated capture", async () => {
    const raw = structuredClone(itemsCapture.document) as { data: unknown };
    const input = { ...(await docs()), items: raw.data as ItemsDocument };
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems.length).toBeGreaterThan(0);
    for (const p of problems) expect(p).toMatch(/is still its translation key/);
  });

  it("fails when a weapon slot reaches something that is not a part", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const slots = (items[M4A1]!.properties as { slots: { filters: { allowedItems: string[] } }[] })
      .slots;
    slots[0]!.filters.allowedItems.push(GRENADE);
    delete items[GRENADE]!.properties;
    items[GRENADE]!.properties = null;
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems).toEqual([
      `items/${GRENADE} (undefined): allowed in slot mod_pistol_grip of ${M4A1} but is not a part`,
    ]);
  });

  it("fails when no item carries an `updated` timestamp", async () => {
    const input = await docs();
    for (const item of Object.values(input.items.items as Mutable)) delete item.updated;
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems).toContain("items: no item carries an `updated` timestamp");
    expect(problems.filter((p) => p.endsWith("no valid `updated` timestamp")).length).toBe(
      problems.length - 1,
    );
  });

  it("fails on two copies of one trader offer that disagree on price", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    const sellerId = snapshot.parts.find((p) =>
      snapshot.offers[p.id]!.some((o) => o.kind === "cash" && o.preset === undefined),
    )!.id;
    const seller = items[sellerId]!;
    const offers = seller.buyFromTrader as Record<string, unknown>[];
    offers.push({ ...offers[0], priceRUB: Number(offers[0]!.priceRUB) + 1 });
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^prices: trader offers under key .+ disagree on price$/);
  });

  it("says how many problems there were, listing the first fifty", () => {
    expect(new SnapshotDriftError(["a"]).message).toMatch(/\(1 problem\):\n {2}- a$/);
    expect(new SnapshotDriftError(["a", "b"]).message).toMatch(/\(2 problems\)/);
    const many = Array.from({ length: 52 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    const error = new SnapshotDriftError(many);
    expect(error.problems).toHaveLength(52);
    expect(error.message).toMatch(/\(52 problems\)/);
    expect(error.message).toContain("- p49\n  … and 2 more");
    expect(error.message).not.toContain("p50");
  });

  it("fails on a reached owner's slot it cannot read, naming the field", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    type RawSlot = Record<string, unknown> & { filters?: Record<string, unknown> };
    const m4Slots = (items[M4A1]!.properties as { slots: RawSlot[] }).slots;
    delete m4Slots[0]!.nameId;
    m4Slots[1]!.name = "";
    m4Slots[2]!.filters = { allowed: m4Slots[2]!.filters!.allowedItems };
    m4Slots[3]!.id = 7;
    m4Slots[4]!.required = "true";
    (m4Slots as unknown[]).push(null);
    (items[PM]!.properties as Record<string, unknown>).slots = { mod_magazine: {} };
    const at = `items/${M4A1}: properties.slots`;
    // Parts those slots no longer reach are also missed by the quests that ask for them.
    const problems = driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    expect(problems.filter((p) => !p.startsWith("tasks/"))).toEqual([
      `${at}[0].nameId is not a non-empty string`,
      `${at}[1].name is not a non-empty string`,
      `${at}[2].filters.allowedItems is not an array`,
      `${at}[3].id is not a non-empty string`,
      `${at}[4].required is not a boolean`,
      `${at}[${m4Slots.length - 1}] is not an object`,
      `items/${PM}: properties.slots is not an array`,
      // With those slots gone, the weapons' presets no longer place.
      expect.stringMatching(new RegExp(`^presets/${PM_DEFAULT}: unreachable: `)),
      expect.stringMatching(new RegExp(`^presets/${M4A1_2K17}: unreachable: `)),
      expect.stringMatching(new RegExp(`^presets/${M4A1_SOPMOD}: unreachable: `)),
      expect.stringMatching(new RegExp(`^presets/${M4A1_CARBINE}: unreachable: `)),
    ]);
  });

  it("accepts a reached part whose slots are absent or null", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    const { snapshot } = buildBuilderSnapshot(structuredClone(input), "fixtures");
    const leaves = snapshot.parts.filter((p) => snapshot.slots[p.id] === undefined).slice(0, 2);
    expect(leaves).toHaveLength(2);
    const [absent, nulled] = leaves.map((p) => items[p.id]!.properties as Record<string, unknown>);
    delete absent!.slots;
    nulled!.slots = null;
    expect(() => buildBuilderSnapshot(input, "fixtures")).not.toThrow();
  });

  it("does not read the slots of an owner no weapon reaches", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    (items[SP81]!.properties as Record<string, unknown>).slots = [{ nameId: 3 }];
    expect(() => buildBuilderSnapshot(input, "fixtures")).not.toThrow();
  });

  it("fails on a preset with no base, and on a snapshot item's preset with no normalizedName", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    items.oddPreset = { id: "oddPreset", properties: { propertiesType: "ItemPropertiesPreset" } };
    delete items[PM_DEFAULT]!.normalizedName;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${PM_DEFAULT} (ItemPropertiesPreset): normalizedName is not a non-empty string`,
      "items/oddPreset (ItemPropertiesPreset): properties.baseItem is not a string",
      "presets/oddPreset: schema: properties.baseItem: expected a string",
    ]);
  });

  describe("a preset upstream ships with parts that conflict with each other", () => {
    const [EXEMPT] = SELF_CONFLICTING_PRESETS;
    const OTHER = "ffffffffffffffffffffffff";

    /** The SOPMOD II again under `id`, with two of its parts made to conflict if asked. */
    async function withPreset(id: string, conflict: boolean): Promise<SnapshotDocuments> {
      const input = await docs();
      const items = input.items.items as unknown as Record<
        string,
        { id: string; containsItems: { item: string }[]; conflictingItems: string[] }
      >;
      const copy = { ...structuredClone(items[M4A1_SOPMOD]!), id };
      items[id] = copy;
      if (conflict) {
        // Its own part, so the captured SOPMOD II is left able to place.
        const barrel = `${BARREL_10_3.slice(0, -1)}f`;
        items[barrel] = { ...structuredClone(items[BARREL_10_3]!), id: barrel };
        for (const item of Object.values(input.items.items) as {
          properties?: { slots?: { filters?: { allowedItems?: string[] } }[] | null } | null;
        }[]) {
          for (const slot of item.properties?.slots ?? []) {
            const allowed = slot.filters?.allowedItems;
            if (allowed?.includes(BARREL_10_3)) allowed.push(barrel);
          }
        }
        const swapped = copy.containsItems.find((c) => c.item === BARREL_10_3)!;
        swapped.item = barrel;
        const other = copy.containsItems.find((c) => c.item !== barrel && c.item !== M4A1)!;
        items[barrel].conflictingItems = [other.item];
      }
      return input;
    }

    const presetIds = (input: SnapshotDocuments): string[] =>
      buildBuilderSnapshot(input, "fixtures").snapshot.presets[M4A1]!.map((p) => p.id);

    it("leaves out a listed one and keeps the weapon's others", async () => {
      const ids = presetIds(await withPreset(EXEMPT!, true));
      expect(ids).not.toContain(EXEMPT);
      expect(ids).toEqual(expect.arrayContaining([M4A1_CARBINE, M4A1_SOPMOD]));
    });

    it("still fails on one that is not listed", async () => {
      const input = await withPreset(OTHER, true);
      expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
        expect.stringMatching(new RegExp(`^presets/${OTHER}: no-fit: `)),
      ]);
    });

    it("keeps a listed one once upstream's data lets it fit", async () => {
      expect(presetIds(await withPreset(EXEMPT!, false))).toContain(EXEMPT);
    });

    it("still fails on a listed one that breaks any other way", async () => {
      const input = await withPreset(EXEMPT!, false);
      delete (input.items.items as unknown as Mutable)[EXEMPT!]!.containsItems;
      expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
        expect.stringMatching(new RegExp(`^presets/${EXEMPT}: schema: containsItems`)),
      ]);
    });
  });

  it("fails on a weapon preset whose names are still translation keys", async () => {
    const input = await docs();
    const items = input.items.items as Mutable;
    items[PM_DEFAULT]!.name = `${PM_DEFAULT} Name`;
    items[M4A1_SOPMOD]!.shortName = `${M4A1_SOPMOD} ShortName`;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `items/${PM_DEFAULT}: name is still its translation key; the _en document did not apply`,
      `items/${M4A1_SOPMOD}: shortName is still its translation key; the _en document did not apply`,
    ]);
  });

  it("fails on task and trader names that are still translation keys", async () => {
    const input = await docs();
    const tasks = input.tasks.tasks as Mutable;
    const [taskId] = Object.keys(tasks);
    tasks[taskId!]!.name = `${taskId} name`;
    const traders = input.traders as unknown as Mutable;
    traders[PRAPOR]!.name = `${PRAPOR} Nickname`;
    expect(driftOf(() => buildBuilderSnapshot(input, "fixtures"))).toEqual([
      `tasks/${taskId}: name is still its translation key; the _en document did not apply`,
      `traders/${PRAPOR}: name is still its translation key; the _en document did not apply`,
    ]);
  });

  describe("a Gunsmith quest", () => {
    const QUEST = "5ac244eb86f7741356335af1"; // Gunsmith - M4A1
    const PART_9 = "5b47825886f77468074618d3";
    type Task = Record<string, unknown> & { objectives: Record<string, unknown>[] };
    const after = async (change: (task: Task, input: SnapshotDocuments) => void, id = QUEST) => {
      const input = structuredClone(await docs());
      change(input.tasks.tasks[id] as Task, input);
      return driftOf(() => buildBuilderSnapshot(input, "fixtures"));
    };

    it("fails on objectives, limits or requirements it cannot read", async () => {
      expect(await after((t) => delete (t as Partial<Task>).objectives)).toEqual([
        `tasks/${QUEST}: objectives is not an array`,
      ]);
      expect(
        await after((t) => {
          (t.objectives[0]!.buildAttributes as Mutable).recoil!.compareMethod = "<";
        }),
      ).toEqual([
        expect.stringContaining(
          `tasks/${QUEST}: objectives[0].buildAttributes.recoil.compareMethod`,
        ),
      ]);
      expect(
        await after((t) => {
          (t.objectives[0]!.buildAttributes as Mutable).colour = { value: 1, compareMethod: ">=" };
        }),
      ).toEqual([expect.stringContaining("colour")]);
      expect(await after((t) => delete t.minPlayerLevel)).toEqual([
        expect.stringContaining(`tasks/${QUEST}: minPlayerLevel`),
      ]);
      expect(await after((t) => (t.factionName = "Scav"))).toEqual([
        expect.stringContaining(`tasks/${QUEST}: factionName`),
      ]);
      expect(
        await after((t) => {
          t.traderRequirements = [{ requirementType: "reputation", value: 1, trader: PRAPOR }];
        }),
      ).toEqual([`tasks/${QUEST}: cannot read its requirement of trader ${PRAPOR} (reputation)`]);
    });

    it("fails on a part, part type or earlier quest that is not there", async () => {
      expect(await after((t) => (t.objectives[0]!.containsAll = [M855A1]))).toEqual([
        `tasks/${QUEST}: asks for ${M855A1}, which is not a part a gun can take`,
      ]);
      expect(await after((t) => (t.objectives[0]!.containsCategory = ["nope"]))).toEqual([
        `tasks/${QUEST}: asks for part type nope, which has no name`,
      ]);
      expect(
        await after((t, input) => {
          input.items.itemCategories!["empty"] = { name: "empty Name" };
          t.objectives[0]!.containsCategory = ["empty"];
        }),
      ).toEqual([
        "itemCategories/empty: name is still its translation key; the _en document did not apply",
        `tasks/${QUEST}: asks for part type empty, which no part is`,
      ]);
      expect(
        await after((t) => (t.taskRequirements = [{ task: "gone", status: ["complete"] }]), PART_9),
      ).toEqual([`tasks/${PART_9}: comes after gone, which is not in the tasks document`]);
    });

    it("fails when an earlier quest cannot be read, or the document has no part types", async () => {
      const PART_8 = "63987301e11ec11ff5504036";
      expect(await after((t) => delete t.minPlayerLevel, PART_8)).toEqual([
        expect.stringContaining(`tasks/${PART_8}: minPlayerLevel`),
      ]);
      expect(await after((_, input) => delete input.items.itemCategories)).toEqual([
        `tasks/${QUEST}: asks for part type ${SILENCER}, which has no name`,
      ]);
    });

    it("carries a hidden gate, and a quest that only has to be active", async () => {
      const input = structuredClone(await docs());
      const task = input.tasks.tasks[PART_9] as Task;
      task.otherRequirements = [{ type: "globalVariable" }];
      task.taskRequirements = [{ task: QUEST, status: ["complete", "active"] }];
      const { snapshot } = buildBuilderSnapshot(input, "fixtures");
      expect(snapshot.gunsmith.quests[1]).toMatchObject({
        hiddenGate: true,
        after: [{ quest: "gunsmith-m4a1-usec", active: true }],
      });
    });

    it("fails on a gun the snapshot does not hold, from upstream only", async () => {
      const input = await docs();
      const problems = driftOf(() => buildBuilderSnapshot(input, "upstream"));
      expect(problems).toContain(
        "tasks/639872fe8871e1272b10ccf6: asks for gun 5bb2475ed4351e00853264e3, which is not a buildable weapon",
      );
    });
  });

  it("prices an ingredient at its flea price only, ignoring its own trader offers", async () => {
    // Screws and nuts: the PM preset barter's input, and no weapon or part.
    const input = await docs();
    const items = input.items.items as Mutable;
    const offer = { trader: PRAPOR, currency: "RUB", minTraderLevel: 1, taskUnlock: null };
    items[SCREW_NUTS]!.buyFromTrader = [
      { ...offer, priceRUB: 100 },
      { ...offer, priceRUB: 200 },
    ];
    const { snapshot, prices } = buildBuilderSnapshot(input, "fixtures");
    expect(snapshot.ingredientNames[SCREW_NUTS]).toBeDefined();
    expect(prices.prices.items[SCREW_NUTS]).toBeDefined();
    expect(Object.keys(prices.prices.trader).filter((k) => k.startsWith(`${SCREW_NUTS}|`))).toEqual(
      [],
    );
  });
});

describe("buildBuilderSnapshot from upstream", () => {
  it("fails a snapshot below the floors, which strict parsing alone cannot catch", async () => {
    // The fixture capture is small by design; built as upstream, it is what a gutted release
    // would look like.
    const { snapshot } = buildBuilderSnapshot(await docs(), "fixtures");
    const all = Object.values(snapshot.offers).flat();
    const presetOffers = all.filter((o) => o.kind !== "flea" && o.preset !== undefined).length;
    const barterOffers = all.filter((o) => o.kind === "barter").length;
    const questOffers = all.filter((o) => o.kind !== "flea" && o.vendor.taskUnlock !== null).length;
    const note = "rows went unrecognised";
    const input = await docs();
    // The captured quests for guns that are not captured are drift from upstream.
    const problems = driftOf(() => buildBuilderSnapshot(input, "upstream"));
    expect(problems.filter((p) => !p.startsWith("tasks/"))).toEqual([
      `floors: barterOffers ${barterOffers}, below the floor of ${UPSTREAM_FLOORS.barterOffers}; ${note}`,
      `floors: foregrips ${snapshot.kinds.foregrip.length}, below the floor of ${UPSTREAM_FLOORS.foregrips}; ${note}`,
      `floors: gunsmithQuests 2, below the floor of ${UPSTREAM_FLOORS.gunsmithQuests}; ${note}`,
      `floors: ironSights ${snapshot.kinds.ironSight.length}, below the floor of ${UPSTREAM_FLOORS.ironSights}; ${note}`,
      `floors: lights ${snapshot.kinds.light.length}, below the floor of ${UPSTREAM_FLOORS.lights}; ${note}`,
      `floors: parts ${snapshot.parts.length}, below the floor of ${UPSTREAM_FLOORS.parts}; ${note}`,
      `floors: presetOffers ${presetOffers}, below the floor of ${UPSTREAM_FLOORS.presetOffers}; ${note}`,
      `floors: presetWeapons ${Object.keys(snapshot.presets).length}, below the floor of ${UPSTREAM_FLOORS.presetWeapons}; ${note}`,
      `floors: presets ${Object.values(snapshot.presets).flat().length}, below the floor of ${UPSTREAM_FLOORS.presets}; ${note}`,
      `floors: questOffers ${questOffers}, below the floor of ${UPSTREAM_FLOORS.questOffers}; ${note}`,
      `floors: suppressors ${snapshot.kinds.suppressor.length}, below the floor of ${UPSTREAM_FLOORS.suppressors}; ${note}`,
      `floors: weapons ${snapshot.weapons.length}, below the floor of ${UPSTREAM_FLOORS.weapons}; ${note}`,
    ]);
    expect(presetOffers).toBeGreaterThan(0);
    expect(barterOffers).toBeGreaterThan(0);
    expect(questOffers).toBe(7);
  });
});

describe("floorProblems", () => {
  const live = {
    weapons: 164,
    parts: 2335,
    presetOffers: 303,
    barterOffers: 304,
    presets: 399,
    presetWeapons: 164,
    questOffers: 90,
    gunsmithQuests: 27,
    suppressors: 92,
    foregrips: 65,
    lights: 29,
    ironSights: 133,
  };
  it("passes live-sized counts, and counts exactly at a floor", () => {
    expect(floorProblems(live, UPSTREAM_FLOORS)).toEqual([]);
    expect(floorProblems(UPSTREAM_FLOORS, UPSTREAM_FLOORS)).toEqual([]);
  });

  it("names each count below its floor", () => {
    expect(floorProblems({ ...live, parts: 0 }, UPSTREAM_FLOORS)).toEqual([
      `floors: parts 0, below the floor of ${UPSTREAM_FLOORS.parts}; rows went unrecognised`,
    ]);
  });
});

describe("keptQuestProblems", () => {
  it("passes up to a profile's completedQuests cap and names a count above it", () => {
    expect(keptQuestProblems(71)).toEqual([]);
    expect(keptQuestProblems(COMPLETED_QUESTS_CAP)).toEqual([]);
    expect(keptQuestProblems(4, 3)).toEqual([
      "tasks: 4 quests kept, more than a profile can record (3)",
    ]);
  });
});
