import { beforeAll, describe, expect, it } from "vitest";
import {
  partsById,
  resolveBuild,
  type AttachablePart,
  type PricedPreset,
  type PriceGate,
  type WeaponListItem,
  type WeaponTree,
} from "@tarkov/data";
import { optimize } from "@tarkov/optimizer";
import { capturedBench } from "../../../test/bench.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { tinyTree } from "../../../test/tiny-tree.js";
import { adaptWeapon } from "../../data-adapters/adapters.js";
import {
  asksOf,
  excludedBy,
  MAX_KEPT,
  offeredFor,
  optionsFrom,
  reachableParts,
  type AutoOptions,
  type PartKinds,
} from "./auto-options.js";

const KINDS: PartKinds = {
  suppressor: new Set(["can", "dear-can"]),
  foregrip: new Set(["grip"]),
  light: new Set(["laser"]),
  ironSight: new Set(["rear", "front"]),
};
const flea = { vendor: { __typename: "FleaMarket", minPlayerLevel: 1 }, priceRUB: 100 };

function part(id: string, over: object = {}, sold = true): AttachablePart {
  return {
    id,
    shortName: id.toUpperCase(),
    types: [],
    buyFor: sold ? [flea] : [],
    properties: { propertiesType: "ItemPropertiesWeaponMod", ...over },
  } as unknown as AttachablePart;
}
const scope = (id: string, zoom: number, sold = true) =>
  part(id, { propertiesType: "ItemPropertiesScope", zoom }, sold);
const mag = (id: string, capacity: number, sold = true) =>
  part(id, { propertiesType: "ItemPropertiesMagazine", capacity }, sold);

const ALL = [
  part("can"),
  part("grip"),
  part("laser"),
  scope("rear", 1),
  scope("front", 1),
  scope("dot", 1),
  scope("holo", 1.9),
  scope("prism", 2),
  scope("lpvo", 5.9),
  scope("sniper", 6),
  mag("m10", 10),
  mag("m30", 30),
  mag("m45", 45),
  mag("m60", 60),
  part("rail"),
];
const NONE: AutoOptions = {
  suppressor: false,
  light: false,
  foregrip: false,
  sight: "none",
  magazine: null,
  budgetText: "",
  onlyBuyable: true,
  keep: [],
  leaveOut: [],
};
/** A gun with one slot that takes any of `parts`. */
const gunFor = (parts: readonly AttachablePart[]) => ({
  weapon: part("gun") as unknown as WeaponListItem,
  tree: tinyTree("gun", [{ nameId: "mod_any", items: parts.map((p) => p.id) }]),
  presets: [] as PricedPreset[],
});
const offered = (parts: readonly AttachablePart[]) => offeredFor(parts, KINDS, gunFor(parts).tree);
const started = (
  build: Readonly<Record<string, string>>,
  parts: readonly AttachablePart[] = ALL,
  gate: PriceGate = LL2_PROFILE,
) => optionsFrom(build, parts, KINDS, gate, gunFor(parts));
const fit = (...ids: string[]) => Object.fromEntries(ids.map((id, i) => [`slot${i}`, id]));

describe("reachableParts", () => {
  it("holds each part the gun can take at any depth once, and nothing the data lacks", () => {
    const tree = tinyTree("gun", [
      { nameId: "mod_a", items: ["can", ["rail", [{ nameId: "mod_b", items: ["can", "dot"] }]]] },
      { nameId: "mod_c", items: ["gone"] },
    ]);
    const ids = reachableParts(tree, partsById(ALL)).map((p) => p.id);
    expect([...ids].sort()).toEqual(["can", "dot", "rail"]);
  });
});

describe("offeredFor", () => {
  it("offers every control with a part behind it", () => {
    expect(offered(ALL)).toEqual({
      suppressor: true,
      light: true,
      foregrip: true,
      sights: ["irons", "reddot", "mid", "far"],
      magazines: [30, 40, 60],
      anyMagazine: true,
    });
  });
  it("does not offer iron sights that only sit on an optic", () => {
    const tree = tinyTree("gun", [
      { nameId: "mod_scope", items: [["sniper", [{ nameId: "mod_mount", items: ["rear"] }]]] },
    ]);
    expect(offeredFor(reachableParts(tree, partsById(ALL)), KINDS, tree).sights).toEqual(["far"]);
  });
  it("offers none of them to a gun that takes none", () => {
    expect(offered([part("rail"), mag("m10", 10)])).toEqual({
      suppressor: false,
      light: false,
      foregrip: false,
      sights: [],
      magazines: [],
      anyMagazine: true,
    });
  });
});

describe("optionsFrom", () => {
  it("starts from what the build has", () => {
    expect(started(fit("can", "grip", "laser", "dot", "rear", "m45"))).toEqual({
      ...NONE,
      suppressor: true,
      light: true,
      foregrip: true,
      sight: "reddot",
      magazine: 40,
    });
    expect(started({})).toEqual({ ...NONE, sight: "any", magazine: 0 });
    expect(started(fit("rear", "m10"), ALL, null)).toEqual({
      ...NONE,
      sight: "irons",
      magazine: 0,
    });
  });
  it("asks for nothing the player can't get", () => {
    const parts = [
      part("can", {}, false),
      part("laser"),
      scope("sniper", 8, false),
      mag("m60", 60, false),
      mag("m30", 30),
    ];
    expect(started(fit("can", "laser", "sniper", "m60"), parts)).toEqual({
      ...NONE,
      light: true,
      magazine: 30,
    });
  });
  it("asks for any sight and magazine when the player can't get what the build has", () => {
    const parts = [
      scope("sniper", 8, false),
      scope("dot", 1),
      mag("m60", 60, false),
      mag("m10", 10),
    ];
    expect(started(fit("sniper", "m60"), parts)).toEqual({ ...NONE, sight: "any", magazine: 0 });
  });
  it("asks for no sight or magazine when the gun takes none, or the player can get none", () => {
    expect(started({}, [part("rail")])).toEqual(NONE);
    const parts = [scope("sniper", 8, false), mag("m60", 60, false)];
    expect(started(fit("sniper", "m60"), parts)).toEqual(NONE);
  });
  it("still asks for a kind when the player can get another part of it", () => {
    const parts = [part("dear-can", {}, false), part("can")];
    expect(started(fit("dear-can"), parts).suppressor).toBe(true);
  });
  it("counts a part only when the player can get what holds it, alone or with the gun", () => {
    const parts = [part("rail", {}, false), part("laser")];
    const tree = tinyTree("gun", [
      { nameId: "mod_mount", items: [["rail", [{ nameId: "mod_tactical", items: ["laser"] }]]] },
    ]);
    const build = { mod_mount: "rail", "mod_mount/mod_tactical": "laser" };
    const withPresets = (presets: PricedPreset[]) =>
      optionsFrom(build, parts, KINDS, LL2_PROFILE, { ...gunFor(parts), tree, presets }).light;
    expect(withPresets([])).toBe(false);
    const preset = { id: "p", attachments: { mod_mount: "rail" }, buyFor: [flea], types: [] };
    expect(withPresets([preset as unknown as PricedPreset])).toBe(true);
  });
});

describe("asksOf", () => {
  const full: AutoOptions = {
    ...NONE,
    suppressor: true,
    light: true,
    foregrip: true,
    sight: "mid",
    magazine: 40,
    keep: ["rail", "dot"],
  };
  const asks = asksOf(full, ALL, KINDS);
  it("names each must-have, with the parts that meet it", () => {
    expect(asks.map((a) => [a.label, [...a.ids]])).toEqual([
      ["a suppressor", ["can"]],
      ["a light or laser", ["laser"]],
      ["a foregrip", ["grip"]],
      ["a 2–5× sight", ["prism", "lpvo"]],
      ["a magazine of 40 rounds or more", ["m45", "m60"]],
      ["the RAIL", ["rail"]],
      ["the DOT", ["dot"]],
    ]);
  });
  it("steps a sight and a magazine down one at a time, and undoes any other ask whole", () => {
    const labels = (o: AutoOptions) => asksOf(o, ALL, KINDS).map((a) => a.label);
    const less: Record<string, string> = {
      "a 2–5× sight": "a sight",
      "a magazine of 40 rounds or more": "a magazine",
    };
    for (const ask of asks) {
      const next = asks.flatMap((a) => (a === ask ? (less[a.label] ?? []) : a.label));
      expect(labels(ask.clear(full))).toEqual(next);
    }
    const any = { ...NONE, sight: "any", magazine: 0 } as const;
    expect(labels(any)).toEqual(["a sight", "a magazine"]);
    expect(asksOf(any, ALL, KINDS).map((a) => a.clear(any))).toEqual([
      { ...any, sight: "none" },
      { ...any, magazine: null },
    ]);
  });
  it("counts iron sights and optics as a sight, and any size of magazine as a magazine", () => {
    const any = asksOf({ ...NONE, sight: "any", magazine: 0 }, ALL, KINDS);
    expect(any.map((a) => [...a.ids])).toEqual([
      ["rear", "front", "dot", "holo", "prism", "lpvo", "sniper"],
      ["m10", "m30", "m45", "m60"],
    ]);
  });
  it("never asks a gun that takes no sight or magazine for one", () => {
    expect(asksOf({ ...NONE, sight: "any", magazine: 0 }, [part("rail")], KINDS)).toEqual([]);
  });
  it("tells sights apart by zoom, and iron sights from a red dot", () => {
    const ids = (sight: AutoOptions["sight"]) =>
      asksOf({ ...NONE, sight }, ALL, KINDS).flatMap((a) => [...a.ids]);
    expect(ids("none")).toEqual([]);
    expect(ids("irons")).toEqual(["rear", "front"]);
    expect(ids("reddot")).toEqual(["dot", "holo"]);
    expect(ids("far")).toEqual(["sniper"]);
  });
  it("never asks for more than the solver takes", () => {
    const keep = Array.from({ length: 40 }, (_, i) => `p${i}`);
    expect(asksOf({ ...full, keep }, ALL, KINDS)).toHaveLength(31);
    expect(asksOf({ ...NONE, keep }, ALL, KINDS)).toHaveLength(MAX_KEPT);
  });
});

describe("excludedBy", () => {
  const tree = tinyTree("gun", [
    {
      nameId: "mod_scope",
      items: ["dot", "rear", ["rail", [{ nameId: "mod_scope_001", items: ["sniper"] }]]],
    },
    { nameId: "mod_muzzle", items: ["can"] },
    { nameId: "mod_tactical", items: ["laser", "holo"] },
  ]);
  const reachable = reachableParts(tree, partsById(ALL));
  const excluded = (over: Partial<AutoOptions>) =>
    [...excludedBy({ ...NONE, ...over }, reachable, KINDS, tree)].sort();
  it("leaves out what the player left out", () => {
    expect(excluded({})).toEqual([]);
    expect(excluded({ sight: "reddot", leaveOut: ["can"] })).toEqual(["can"]);
  });
  it("keeps optics and their mounts off a gun with iron sights", () => {
    expect(excluded({ sight: "irons", leaveOut: ["can"] })).toEqual([
      "can",
      "dot",
      "holo",
      "rail",
      "sniper",
    ]);
  });
});

describe("on the captured guns", () => {
  let data: Awaited<ReturnType<typeof capturedBuilderData>>;
  beforeAll(async () => {
    data = await capturedBuilderData();
  });
  async function gun(weaponId: string) {
    const { bench, presets } = await capturedBench(weaponId);
    const { suppressor, foregrip, light, ironSight } = data.snapshot.kinds;
    const kinds: PartKinds = {
      suppressor: new Set(suppressor),
      foregrip: new Set(foregrip),
      light: new Set(light),
      ironSight: new Set(ironSight),
    };
    const reachable = reachableParts(bench.tree, bench.parts);
    const solve = (options: AutoOptions, gate: PriceGate) =>
      optimize({
        weapon: adaptWeapon(bench.weapon),
        weaponItem: bench.weapon,
        presets,
        slotTree: bench.tree,
        parts: [...bench.parts.values()],
        constraints: {
          profile: gate,
          pinnedSlots: new Map(),
          needs: asksOf(options, reachable, kinds).map((a) => a.ids),
          excluded: excludedBy(options, reachable, kinds, bench.tree),
        },
        objective: { type: "blend", recoilWeight: 0.5 },
        timeoutMs: 20_000,
      });
    const from = (build: Readonly<Record<string, string>>, gate: PriceGate) =>
      optionsFrom(build, reachable, kinds, gate, { ...bench, presets });
    const offers = offeredFor(reachable, kinds, bench.tree);
    return { bench, kinds, reachable, solve, from, offers };
  }
  const fitted =
    (bench: { tree: WeaponTree; parts: ReadonlyMap<string, AttachablePart> }) =>
    (result: ReturnType<typeof optimize>) =>
      result.ok
        ? resolveBuild(bench.tree, result.build.attachments, bench.parts).placed.map((p) => p.part)
        : [];

  it("starts the 24-part M4A1 at a magazine the player can buy, and a build meets it all", async () => {
    const { bench, kinds, reachable, solve, from } = await gun(M4A1);
    const options = from(M4A1_24, LL2_PROFILE);
    // Its PMAG D60 is out of reach, and no other magazine here holds more than 30. The BRAVO4 is 4x.
    expect(options).toEqual({
      ...NONE,
      suppressor: true,
      light: true,
      foregrip: true,
      sight: "mid",
      magazine: 30,
    });
    const on = fitted(bench)(solve(options, LL2_PROFILE));
    for (const { label, ids } of asksOf(options, reachable, kinds)) {
      expect(
        on.some((p) => ids.has(p.id)),
        label,
      ).toBe(true);
    }
  });

  it("gives a gun on iron sights no optic", async () => {
    const { bench, kinds, solve, offers } = await gun(M4A1);
    const on = fitted(bench)(solve({ ...NONE, sight: "irons" }, LL2_PROFILE));
    const sights = on.filter((p) => p.properties.propertiesType === "ItemPropertiesScope");
    expect(sights.length).toBeGreaterThan(0);
    expect(sights.filter((p) => !kinds.ironSight.has(p.id))).toEqual([]);
    expect(offers.magazines).toEqual([30, 40, 60]);
  });

  it("offers a TT Gold, which takes only its magazine, nothing", async () => {
    const { offers } = await gun("5b3b713c5acfc4330140bd8d");
    expect(offers).toEqual({
      suppressor: false,
      light: false,
      foregrip: false,
      sights: [],
      magazines: [],
      anyMagazine: true,
    });
  });
});
