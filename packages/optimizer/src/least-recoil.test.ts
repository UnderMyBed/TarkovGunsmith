import { afterEach, describe, expect, it, vi } from "vitest";
import type { AttachablePart, PlayerProfile, PresetContents } from "@tarkov/data";
import {
  SMALL_MODS,
  SMALL_TREE,
  SMALL_WEAPON,
  SMALL_WEAPON_ITEM,
  SMALL_WEAPON_PRICE,
} from "./__fixtures__/small-weapon.js";
import { tinyTree, type SlotSpec } from "./__fixtures__/tree.js";
import { leastRecoil, PACKED_LIMITS } from "./least-recoil.js";
import type { LeastRecoilInput, LeastRecoilResult, OptimizationConstraints } from "./types.js";

/* What the random weapons of `least-recoil.property.test.ts` don't pin: each rule by itself. */

afterEach(() => {
  vi.restoreAllMocks();
});

const flea: PlayerProfile = {
  mode: "basic",
  traders: { prapor: 1, therapist: 1, skier: 1, peacekeeper: 1, mechanic: 1, ragman: 1, jaeger: 1 },
  flea: true,
  // The fixtures' flea offers carry minPlayerLevel: 15.
  level: 15,
};

interface PartSpec {
  recoil?: number;
  ergonomics?: number;
  /** Roubles on the flea; `null` is a listing with no known price; `"unsold"` is no offer. */
  price?: number | null | "unsold";
  conflicts?: string[];
}

/** A part like the small weapon's brake, with its own figures. */
const part = (id: string, spec: PartSpec = {}): AttachablePart => {
  const { price = 1000 } = spec;
  return {
    ...SMALL_MODS[0]!,
    id,
    name: id,
    shortName: id,
    properties: {
      propertiesType: "ItemPropertiesWeaponMod",
      ergonomics: spec.ergonomics ?? 0,
      recoilModifier: spec.recoil ?? 0,
      accuracyModifier: 0,
      velocity: 0,
    },
    conflictingItems: spec.conflicts ?? [],
    buyFor: price === "unsold" ? [] : [{ ...SMALL_MODS[0]!.buyFor![0]!, priceRUB: price }],
  };
};
const withParts = (parts: AttachablePart[], slots: SlotSpec[]) => ({
  parts,
  slotTree: { ...tinyTree("weap1", slots), weaponName: "Test Rifle" },
});

function least(
  minErgonomics: number,
  {
    constraints,
    ...rest
  }: Partial<Omit<LeastRecoilInput, "constraints">> & {
    constraints?: Partial<OptimizationConstraints>;
  } = {},
) {
  return leastRecoil({
    weapon: SMALL_WEAPON,
    weaponItem: SMALL_WEAPON_ITEM,
    slotTree: SMALL_TREE,
    parts: SMALL_MODS,
    ...rest,
    constraints: { profile: flea, pinnedSlots: new Map(), ...constraints },
  })(minErgonomics);
}

/** The parts of the build found, or why there is none. */
function partsOf(result: LeastRecoilResult) {
  return result.ok ? result.build.attachments : result.reason;
}

const BRAKE = { muzzle: "muzzle_brake", grip: "grip_vertical", stock: "stock_standard" };
const SILENCER = { ...BRAKE, muzzle: "muzzle_silencer" };

describe("leastRecoil", () => {
  // With everything else on, the brake gives 65 ergonomics and −22% recoil, the silencer 66 and −18%.
  it("finds the least recoil at each ergonomics, up to the most any build has", () => {
    expect(partsOf(least(0))).toEqual(BRAKE);
    expect(partsOf(least(65))).toEqual(BRAKE);
    expect(partsOf(least(65.01))).toEqual(SILENCER);
    expect(partsOf(least(66))).toEqual(SILENCER);
    expect(least(66.01)).toEqual({ ok: false, reason: "none" });
  });

  it("returns the build and its stats as `optimize` does", () => {
    const result = least(66);
    if (!result.ok) throw new Error(result.reason);
    expect(result.build).toEqual({
      version: 6,
      weaponId: "weap1",
      attachments: SILENCER,
      orphaned: [],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    expect(result.stats.ergonomics).toBe(66);
    expect(result.stats.verticalRecoil).toBeCloseTo(82, 9);
  });

  it("counts an ergonomics met exactly, whatever its binary sum", () => {
    // 0.7 + 0.1 is 0.7999999999999999 in binary.
    const decimals = {
      ...withParts(
        [part("a", { ergonomics: 0.7 }), part("b", { ergonomics: 0.1 })],
        [
          { nameId: "a", items: ["a"] },
          { nameId: "b", items: ["b"] },
        ],
      ),
      weapon: { ...SMALL_WEAPON, baseErgonomics: 0 },
    };
    expect(partsOf(least(0.8, decimals))).toEqual({ a: "a", b: "b" });
    expect(least(0.8001, decimals)).toEqual({ ok: false, reason: "none" });
    // 50 − 50.1 is −0.10000000000000142.
    const tenth = withParts([part("a", { ergonomics: 0.1 })], [{ nameId: "a", items: ["a"] }]);
    expect(partsOf(least(50.1, tenth))).toEqual({ a: "a" });
  });

  it("keeps a part that costs more ergonomics than allowed when later ones win it back", () => {
    const heavy = withParts(
      [
        part("heavy", { recoil: -0.3, ergonomics: -20 }),
        part("light", { recoil: -0.1 }),
        part("stock", { ergonomics: 20 }),
      ],
      [
        { nameId: "a", items: ["heavy", "light"] },
        { nameId: "b", items: ["stock"] },
      ],
    );
    expect(partsOf(least(50, heavy))).toEqual({ a: "heavy", b: "stock" });
    expect(partsOf(least(51, heavy))).toEqual({ a: "light", b: "stock" });
  });

  it("passes over a build whose parts clash", () => {
    const clash = withParts(
      [
        part("best", { recoil: -0.3, conflicts: ["stock"] }),
        part("next", { recoil: -0.1 }),
        part("stock", { ergonomics: 5 }),
      ],
      [
        { nameId: "a", items: ["best", "next"] },
        { nameId: "b", items: ["stock"] },
      ],
    );
    expect(partsOf(least(50, clash))).toEqual({ a: "best" });
    expect(partsOf(least(55, clash))).toEqual({ a: "next", b: "stock" });
  });

  describe("of builds with the same recoil", () => {
    const oneSlot = (...parts: AttachablePart[]) =>
      withParts(parts, [{ nameId: "a", items: parts.map((p) => p.id), required: true }]);

    it("takes the cheaper, by a single rouble and with less ergonomics", () => {
      const pair = oneSlot(
        part("dear", { recoil: -0.3, ergonomics: 9, price: 30_001 }),
        part("cheap", { recoil: -0.3, ergonomics: 1, price: 30_000 }),
      );
      expect(partsOf(least(50, pair))).toEqual({ a: "cheap" });
      expect(partsOf(least(52, pair))).toEqual({ a: "dear" });
    });

    it("takes a part of unknown price last", () => {
      const pair = oneSlot(
        part("unknown", { ergonomics: 9, price: null }),
        part("dear", { ergonomics: 1, price: PACKED_LIMITS.price - 1 }),
      );
      expect(partsOf(least(50, pair))).toEqual({ a: "dear" });
      expect(partsOf(least(52, pair))).toEqual({ a: "unknown" });
    });

    it("takes the one with fewer parts when they cost the same", () => {
      const free = withParts(
        [part("free", { ergonomics: 5, price: 0 })],
        [{ nameId: "a", items: ["free"] }],
      );
      expect(partsOf(least(50, free))).toEqual({});
      expect(partsOf(least(51, free))).toEqual({ a: "free" });
    });

    it("takes the one with more ergonomics when they have as many parts too", () => {
      const more = part("more", { recoil: -0.05, ergonomics: 2, conflicts: ["less"] });
      const less = part("less", { recoil: -0.05, ergonomics: -1 });
      for (const [a, b] of [
        [more, less],
        [less, more],
      ] as const) {
        const clash = withParts(
          [a, b],
          [a, b].map(({ id }) => ({ nameId: id, items: [id] })),
        );
        expect(partsOf(least(40, clash))).toEqual({ more: "more" });
      }
    });

    it("lets a rouble outweigh any number of parts", () => {
      const ids = Array.from({ length: 60 }, (_, i) => `free${i}`);
      const many = withParts(
        [
          ...ids.map((id) => part(id, { ergonomics: 1, price: 0 })),
          part("one", { ergonomics: 60, price: 1 }),
        ],
        [...ids, "one"].map((id) => ({ nameId: id, items: [id] })),
      );
      expect(partsOf(least(110, many))).toEqual(Object.fromEntries(ids.map((id) => [id, id])));
    });

    it("never lets the price outweigh the recoil", () => {
      const pair = oneSlot(
        part("steady", { recoil: -0.0002, price: null }),
        part("cheap", { recoil: -0.0001, price: 0 }),
      );
      expect(partsOf(least(50, pair))).toEqual({ a: "steady" });
    });
  });

  describe("ranks builds right up to the limits it allows for", () => {
    it("tells one part apart at the most recoil", () => {
      for (const sign of [-1, 1]) {
        const heavy = withParts(
          [
            part("heavy", { recoil: sign * PACKED_LIMITS.recoil, price: 1_000_001 }),
            part("free", { ergonomics: 5, price: 0 }),
          ],
          [
            { nameId: "a", items: ["heavy"], required: true },
            { nameId: "b", items: ["free"] },
          ],
        );
        expect(partsOf(least(50, heavy))).toEqual({ a: "heavy" });
      }
    });

    it("puts the least recoil before the most parts, all of unknown price", () => {
      const ids = Array.from({ length: PACKED_LIMITS.parts - 1 }, (_, i) => `p${i}`);
      const slots = ids.map((id) => ({ nameId: id, items: [id], required: true }));
      const rack = withParts(
        [
          part("rack", { recoil: -0.0001, price: null }),
          ...ids.map((id) => part(id, { price: null })),
          part("plain", { price: 0 }),
        ],
        [{ nameId: "a", items: [["rack", slots], "plain"], required: true }],
      );
      const found = partsOf(least(50, rack));
      expect(found).toHaveProperty("a", "rack");
      expect(Object.keys(found)).toHaveLength(PACKED_LIMITS.parts);
    });
  });

  describe("keeps what the build is asked for", () => {
    it("pins and locks", () => {
      expect(
        partsOf(least(50, { constraints: { pinnedSlots: new Map([["grip", null]]) } })),
      ).toEqual({ muzzle: "muzzle_brake", stock: "stock_standard" });
      const lockedSlots = new Map([["muzzle", "muzzle_silencer"]]);
      expect(partsOf(least(50, { constraints: { lockedSlots } }))).toEqual(SILENCER);
    });

    it("a part from each need", () => {
      const needs = [new Set(["muzzle_silencer"]), new Set(["grip_vertical", "absent"])];
      expect(partsOf(least(50, { constraints: { needs } }))).toEqual(SILENCER);
    });

    it("no part left out, but for one locked there", () => {
      const excluded = new Set(["muzzle_brake"]);
      expect(partsOf(least(50, { constraints: { excluded } }))).toEqual(SILENCER);
      const lockedSlots = new Map([["muzzle", "muzzle_brake"]]);
      expect(partsOf(least(50, { constraints: { excluded, lockedSlots } }))).toEqual(BRAKE);
    });

    it("or says no build does: a need no part meets, or only a clashing one", () => {
      const needs = [new Set(["absent"])];
      expect(least(50, { constraints: { needs } })).toEqual({ ok: false, reason: "none" });
      const clash = withParts(
        [part("wanted", { conflicts: ["fixed"] }), part("fixed")],
        [
          { nameId: "a", items: ["wanted"] },
          { nameId: "b", items: ["fixed"], required: true },
        ],
      );
      const wanted = { needs: [new Set(["wanted"])] };
      expect(least(50, { ...clash, constraints: wanted })).toEqual({ ok: false, reason: "none" });
    });
  });

  describe("under a budget", () => {
    // The brake, the grip and the stock.
    const cost = SMALL_WEAPON_PRICE + 1500 + 900 + 2200;

    it("returns the build when it fits, and never a cheaper one in its place", () => {
      expect(partsOf(least(50, { constraints: { budgetRub: cost } }))).toEqual(BRAKE);
      expect(least(50, { constraints: { budgetRub: cost - 1 } })).toEqual({
        ok: false,
        reason: "over-budget",
      });
    });

    it("counts a build of unknown price as over it", () => {
      const unknown = withParts(
        [part("a", { recoil: -0.1, price: null })],
        [{ nameId: "a", items: ["a"] }],
      );
      expect(partsOf(least(50, unknown))).toEqual({ a: "a" });
      expect(least(50, { ...unknown, constraints: { budgetRub: 1e9 } })).toEqual({
        ok: false,
        reason: "over-budget",
      });
    });

    it("leaves a locked part nobody prices out of the price", () => {
      const owned = withParts(
        [part("owned", { price: "unsold" }), part("b", { recoil: -0.1 })],
        [
          { nameId: "a", items: ["owned"] },
          { nameId: "b", items: ["b"] },
        ],
      );
      const lockedSlots = new Map([["a", "owned"]]);
      const at = (budgetRub: number) =>
        partsOf(least(50, { ...owned, constraints: { lockedSlots, budgetRub } }));
      expect(at(SMALL_WEAPON_PRICE + 1000)).toEqual({ a: "owned", b: "b" });
      expect(at(SMALL_WEAPON_PRICE + 999)).toBe("over-budget");
    });
  });

  describe("looks at every way the player can buy the gun", () => {
    const kit = withParts(
      [part("kit", { recoil: -0.3, price: "unsold" }), part("shop", { recoil: -0.1 })],
      [{ nameId: "a", items: ["kit", "shop"] }],
    );
    const BARE = SMALL_WEAPON_ITEM.buyFor![0]!;
    const preset = (
      attachments: Record<string, string>,
      priceRUB: number | null = SMALL_WEAPON_PRICE,
      id = "preset",
    ): PresetContents => ({ id, attachments, buyFor: [{ ...BARE, priceRUB }] });

    it("so a part only a preset brings is used", () => {
      const presets = [preset({ a: "kit" }, 90_000)];
      expect(partsOf(least(50, { ...kit, presets }))).toEqual({ a: "kit" });
      const weaponItem = { ...SMALL_WEAPON_ITEM, buyFor: [] };
      expect(partsOf(least(50, { ...kit, presets, weaponItem }))).toEqual({ a: "kit" });
    });

    it("and not one they can't buy", () => {
      const shut = { ...preset({ a: "kit" }), buyFor: [] };
      expect(partsOf(least(50, { ...kit, presets: [shut] }))).toEqual({ a: "shop" });
      const lockedSlots = new Map([["a", "kit"]]);
      const constraints = { lockedSlots };
      expect(partsOf(least(50, { ...kit, presets: [shut], constraints }))).toEqual({ a: "kit" });
    });

    it("and weighs a part no shop sells against any price", () => {
      const free = { ...SMALL_WEAPON_ITEM, buyFor: [{ ...BARE, priceRUB: 0 }] };
      const presets = [preset({ a: "kit" }, null)];
      expect(partsOf(least(50, { ...kit, presets, weaponItem: free }))).toEqual({ a: "kit" });
    });

    it("and has no build when they can't buy the gun at all", () => {
      const weaponItem = { ...SMALL_WEAPON_ITEM, buyFor: [] };
      expect(least(50, { weaponItem })).toEqual({ ok: false, reason: "none" });
    });

    it("uses no more copies of an unsold part than one preset brings", () => {
      const pair = withParts(
        [
          part("kit", { recoil: -0.3, price: "unsold" }),
          part("other", { recoil: -0.2, price: "unsold" }),
          part("shop", { recoil: -0.1 }),
        ],
        [
          { nameId: "a", items: ["kit", "other", "shop"] },
          { nameId: "b", items: ["kit", "other", "shop"] },
        ],
      );
      const one = preset({ a: "kit" }, 1, "one");
      const two = preset({ a: "other", b: "other" }, 1, "two");
      const build = (...presets: PresetContents[]) => {
        const found = partsOf(least(50, { ...pair, presets }));
        return Object.values(found).sort();
      };
      expect(build(one)).toEqual(["kit", "shop"]);
      // 0.3 + 0.1 ties with 0.2 + 0.2, and the shop part costs money.
      expect(build(one, two)).toEqual(["other", "other"]);
      expect(build(preset({ a: "kit", b: "kit" }))).toEqual(["kit", "kit"]);
    });

    describe("and breaks ties by what the whole build costs", () => {
      const tied = (...ids: string[]) =>
        withParts(
          [part("dear", { recoil: -0.1, price: 5000 }), part("cheap", { recoil: -0.1 })],
          ids.map((nameId) => ({ nameId, items: ["dear", "cheap"], required: true })),
        );
      const build = (ids: string[], ...presets: PresetContents[]) =>
        partsOf(least(50, { ...tied(...ids), presets }));

      it("a part the preset brings costs nothing more", () => {
        expect(build(["a"])).toEqual({ a: "cheap" });
        expect(build(["a"], preset({ a: "dear" }, SMALL_WEAPON_PRICE + 999))).toEqual({
          a: "dear",
        });
        expect(build(["a"], preset({ a: "dear" }, SMALL_WEAPON_PRICE + 1001))).toEqual({
          a: "cheap",
        });
      });

      it("but each copy past what it brings does", () => {
        const found = build(["a", "b"], preset({ a: "dear" }, SMALL_WEAPON_PRICE));
        expect(Object.values(found).sort()).toEqual(["cheap", "dear"]);
      });

      it("the cheaper preset wins, listed second and with parts that clash", () => {
        // Each preset's part is best by itself; the dearer has more ergonomics.
        const apart = withParts(
          [
            part("first", { recoil: -0.1, ergonomics: 5, price: 16_000, conflicts: ["second"] }),
            part("second", { recoil: -0.1, price: 16_000 }),
          ],
          [
            { nameId: "a", items: ["first"] },
            { nameId: "b", items: ["second"] },
          ],
        );
        const presets = [
          preset({ a: "first" }, 20_000, "dear"),
          preset({ b: "second" }, 5_000, "cheap"),
        ];
        const weaponItem = { ...SMALL_WEAPON_ITEM, buyFor: [] };
        expect(partsOf(least(50, { ...apart, presets, weaponItem }))).toEqual({ b: "second" });
      });

      it("and a preset of no known price comes last", () => {
        expect(build(["a"], preset({ a: "dear" }, null))).toEqual({ a: "cheap" });
      });
    });

    it("and checks the budget against the cheapest of them", () => {
      const constraints = { budgetRub: SMALL_WEAPON_PRICE };
      expect(partsOf(least(50, { ...kit, constraints }))).toBe("over-budget");
      const presets = [preset({ a: "shop" })];
      expect(partsOf(least(50, { ...kit, constraints, presets }))).toEqual({ a: "shop" });
    });
  });

  it("gives up when time runs out, after 2 s unless told otherwise", () => {
    let now = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now++);
    expect(least(50, { timeoutMs: 0 })).toEqual({ ok: false, reason: "timeout" });
    expect(partsOf(least(50))).toEqual(BRAKE);
    vi.spyOn(Date, "now").mockImplementation(() => (now += 1001));
    expect(least(50)).toEqual({ ok: false, reason: "timeout" });
  });

  it("throws on a broken slot graph rather than calling it a timeout", () => {
    const loop = withParts([part("rail")], [{ nameId: "a", items: ["rail"], required: true }]);
    const owners = {
      ...loop.slotTree.graph.owners,
      rail: loop.slotTree.graph.owners.weap1!,
    };
    const slotTree = { ...loop.slotTree, graph: { ...loop.slotTree.graph, owners } };
    expect(() => least(50, { ...loop, slotTree })).toThrow(/cycle/);
  });
});
