import { afterEach, describe, expect, it, vi } from "vitest";
import type { AttachablePart } from "@tarkov/data";
import {
  SMALL_MODS,
  SMALL_TREE,
  SMALL_WEAPON,
  SMALL_WEAPON_ITEM,
} from "./__fixtures__/small-weapon.js";
import { tinyTree, type SlotSpec } from "./__fixtures__/tree.js";
import { findBuild } from "./find-build.js";
import type { BuildLimit, FindBuildInput } from "./types.js";

/* What the random weapons of `find-build.property.test.ts` don't pin: each way it can end. */

afterEach(() => {
  vi.restoreAllMocks();
});

const atLeast = (stat: BuildLimit["stat"], value: number): BuildLimit => ({
  stat,
  compare: ">=",
  value,
});
const atMost = (stat: BuildLimit["stat"], value: number): BuildLimit => ({
  stat,
  compare: "<=",
  value,
});

function find(extra: Partial<FindBuildInput> = {}) {
  return findBuild({
    weapon: SMALL_WEAPON,
    weaponItem: SMALL_WEAPON_ITEM,
    slotTree: SMALL_TREE,
    parts: SMALL_MODS,
    profile: null,
    needs: [],
    limits: [],
    ...extra,
  });
}

/** A part like the small weapon's brake, with its own figures. */
const like = (id: string, ergonomics: number, weight: number, price: number): AttachablePart => ({
  ...SMALL_MODS[0]!,
  id,
  name: id,
  shortName: id,
  weight,
  properties: {
    propertiesType: "ItemPropertiesWeaponMod",
    ergonomics,
    recoilModifier: 0,
    accuracyModifier: 0,
    velocity: 0,
  },
  buyFor: [{ ...SMALL_MODS[0]!.buyFor![0]!, priceRUB: price }],
});
const withParts = (parts: AttachablePart[], slots: SlotSpec[]) => ({
  parts,
  slotTree: { ...tinyTree("weap1", slots), weaponName: "Test Rifle" },
});

describe("findBuild", () => {
  it("puts nothing on a gun that already does", () => {
    expect(find()).toEqual({ ok: true, attachments: {}, proven: true });
  });

  it("meets needs and limits together, and buys nothing they don't call for", () => {
    // The silencer is a must; 300 recoil has to come down to 260, which takes all but the brake's
    // slot: −8% with it, −4% with the grip and −6% with the stock.
    const needs = [new Set(["muzzle_silencer"])];
    expect(find({ needs })).toEqual({
      ok: true,
      attachments: { muzzle: "muzzle_silencer" },
      proven: true,
    });
    expect(find({ needs, limits: [atMost("recoil", 260)] })).toMatchObject({
      attachments: { muzzle: "muzzle_silencer", stock: "stock_standard" },
    });
    expect(
      find({ needs, limits: [atMost("recoil", 260), atLeast("ergonomics", 66)] }),
    ).toMatchObject({
      attachments: {
        muzzle: "muzzle_silencer",
        grip: "grip_vertical",
        stock: "stock_standard",
      },
    });
  });

  it("counts a limit met exactly", () => {
    expect(find({ limits: [atMost("recoil", 300 * (1 - 0.12 - 0.04 - 0.06))] }).ok).toBe(true);
  });

  it("proves there is none: too much asked, or a part that can't go on", () => {
    const none = { ok: false, reason: "none" };
    expect(find({ limits: [atLeast("ergonomics", 66.1)] })).toEqual(none);
    // Each limit can be met, but not both.
    expect(find({ limits: [atLeast("ergonomics", 60), atMost("weight", 3.3)] })).toEqual(none);
    expect(find({ needs: [new Set(["elsewhere"])] })).toEqual(none);
    expect(find({ needs: [new Set(["muzzle_silencer"]), new Set(["muzzle_brake"])] })).toEqual(
      none,
    );
  });

  it("uses what the profile can't buy only when it has to, gun included", () => {
    const parts = SMALL_MODS.map((p) => (p.id === "muzzle_brake" ? { ...p, buyFor: [] } : p));
    const unsold = { ...SMALL_WEAPON_ITEM, buyFor: [] };
    expect(find({ parts, weaponItem: unsold, limits: [atMost("recoil", 270)] })).toMatchObject({
      attachments: { grip: "grip_vertical", stock: "stock_standard" },
      proven: true,
    });
    expect(find({ parts, limits: [atMost("recoil", 240)] })).toMatchObject({
      attachments: { muzzle: "muzzle_brake" },
      proven: true,
    });
  });

  // One or two of the same part: the floor mixes them, and there is no other part to split on.
  const twice = withParts(
    [like("rail", 4, 0.1, 1000)],
    [
      { nameId: "a", items: ["rail"], required: true },
      { nameId: "b", items: ["rail"] },
    ],
  );

  it("doesn't claim a proof it lacks", () => {
    // 54 ergonomics at 3.1 kg, or 58 at 3.2 kg: neither is 56 at 3.15 kg, which half of each is.
    const limits = [atLeast("ergonomics", 56), atMost("weight", 3.15)];
    expect(find({ ...twice, limits })).toEqual({ ok: false, reason: "not-found" });
    expect(find({ ...twice, limits: limits.slice(0, 1) })).toEqual({
      ok: true,
      attachments: { a: "rail", b: "rail" },
      proven: false,
    });
  });

  it("stops splitting at the most parts it can keep track of", () => {
    // Each slot takes a small step or a big one, and only a mix of them is on the limit.
    const slots = ["a", "b"];
    const parts = slots.flatMap((s) => [like(`${s}1`, 3, 0.1, 1000), like(`${s}2`, 7, 0.1, 9000)]);
    const input = {
      ...withParts(
        parts,
        slots.map((nameId) => ({ nameId, items: [`${nameId}1`, `${nameId}2`], required: true })),
      ),
      limits: [atLeast("ergonomics", 58)],
    };
    const any = new Set(parts.map((p) => p.id));
    expect(find(input)).toMatchObject({ ok: true, proven: true });
    expect(find({ ...input, needs: Array<Set<string>>(31).fill(any) })).toMatchObject({
      ok: true,
      proven: false,
    });
    expect(() => find({ ...input, needs: Array<Set<string>>(32).fill(any) })).toThrow(RangeError);
  });

  it("gives what it has when time runs out, or says it found nothing", () => {
    expect(find({ timeoutMs: -1 })).toEqual({ ok: false, reason: "not-found" });

    let now = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now++);
    // Long enough for a build within the limits, and too short to prove the cheapest.
    const limits = [atLeast("ergonomics", 51)];
    const results = Array.from({ length: 200 }, (_, timeoutMs) => find({ limits, timeoutMs }));
    expect(results[0]).toEqual({ ok: false, reason: "not-found" });
    expect(results.at(-1)).toMatchObject({ ok: true, proven: true });
    expect(results).toContainEqual(expect.objectContaining({ ok: true, proven: false }));
  });

  it("throws on a broken slot graph rather than calling it a timeout", () => {
    const loop = withParts(
      [like("rail", 0, 0, 0)],
      [{ nameId: "a", items: ["rail"], required: true }],
    );
    const owners = {
      ...loop.slotTree.graph.owners,
      rail: loop.slotTree.graph.owners.weap1!,
    };
    const slotTree = { ...loop.slotTree, graph: { ...loop.slotTree.graph, owners } };
    expect(() => find({ ...loop, slotTree })).toThrow(/cycle/);
  });
});
