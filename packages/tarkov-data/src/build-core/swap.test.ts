import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../__test-utils__/fixture-snapshot.js";
import { tinyTree } from "../__test-utils__/tiny-tree.js";
import { conflictsWith, type ConflictFields } from "../conflicts.js";
import { visibleSlots } from "../queries/slot-graph.js";
import { snapshotPartsById, snapshotWeaponTree } from "../snapshot/views.js";
import type { BuildContext } from "./reducer.js";
import { resolveBuild } from "./resolve.js";
import { planSwap, type AsidePart, type SwapPlan } from "./swap.js";

const M4A1 = "5447a9cd4bdc2dbd208b4567";
const M4A1_UPPER = "55d355e64bdc2d962f8b4569";
const ADAR_UPPER = "5c0e2f26d174af02a9625114";
const A2_20 = "68a63ac58e1fe612970728f2";
const GAS_BLOCK_ID = "5ae30e795acfc408fb139a0b";
const FLASH_HIDER = "544a38634bdc2d58388b4568";
const AX15_4 = "63f4ba71f31d4a33b87bd046";

const UPPER = "mod_reciever";
const BARREL = `${UPPER}/mod_barrel`;
const HANDGUARD = `${UPPER}/mod_handguard`;

async function m4a1() {
  const { snapshot } = await fixtureSnapshot();
  const ctx: BuildContext = {
    tree: snapshotWeaponTree(snapshot, M4A1),
    parts: snapshotPartsById(snapshot),
  };
  return { snapshot, ctx, carbine: { ...snapshot.presets[M4A1]![0]!.attachments } };
}

function planned(plan: SwapPlan) {
  if (!plan.ok) throw new Error(`refused: ${plan.reason}`);
  return plan;
}

/** Every part a list of set-aside groups holds, by the path it sat at. */
const flat = (groups: readonly AsidePart[]): Record<string, string> =>
  Object.fromEntries(
    groups.flatMap((g): [string, string][] => [
      [g.path, g.itemId],
      ...Object.entries(g.under).map(([rel, id]): [string, string] => [`${g.path}/${rel}`, id]),
    ]),
  );

const fields = (over: Partial<ConflictFields> = {}): ConflictFields => ({
  conflictingItems: [],
  conflictingSlotIds: [],
  ...over,
});

describe("planSwap", () => {
  it("names only the replaced part when everything on it moves across", async () => {
    const { ctx, carbine } = await m4a1();
    const plan = planned(planSwap(carbine, { path: UPPER, itemId: ADAR_UPPER }, ctx));
    expect(plan.attachments).toEqual({ ...carbine, [UPPER]: ADAR_UPPER });
    expect(plan.cameOff).toEqual([{ path: UPPER, itemId: M4A1_UPPER, under: {} }]);
    expect([...plan.moved].sort()).toEqual(
      Object.keys(carbine)
        .filter((p) => p.startsWith(`${UPPER}/`))
        .sort(),
    );
    expect(plan.clashes).toEqual([]);
  });

  it("changes nothing when the part is already there", async () => {
    const { ctx, carbine } = await m4a1();
    const plan = planned(planSwap(carbine, { path: UPPER, itemId: M4A1_UPPER }, ctx));
    expect(plan).toEqual({ ok: true, attachments: carbine, cameOff: [], moved: [], clashes: [] });
  });

  it("takes a part off with everything sitting on it, as one group", async () => {
    const { ctx, carbine } = await m4a1();
    const plan = planned(planSwap(carbine, { path: UPPER, itemId: null }, ctx));
    expect(plan.cameOff).toHaveLength(1);
    expect(plan.cameOff[0]).toMatchObject({ path: UPPER, itemId: M4A1_UPPER });
    expect({ ...plan.attachments, ...flat(plan.cameOff) }).toEqual(carbine);
    expect(plan.moved).toEqual([]);
  });

  it("takes off the parts whose slots the new one blocks, each a group of its own", async () => {
    const { ctx } = await m4a1();
    const start = {
      [UPPER]: M4A1_UPPER,
      [BARREL]: A2_20,
      [`${BARREL}/mod_gas_block`]: GAS_BLOCK_ID,
      [`${BARREL}/mod_muzzle`]: FLASH_HIDER,
    };
    const plan = planned(planSwap(start, { path: HANDGUARD, itemId: AX15_4 }, ctx));
    expect(plan.clashes.length).toBeGreaterThan(0);
    expect(plan.attachments[HANDGUARD]).toBe(AX15_4);
    expect(plan.attachments[BARREL]).toBe(A2_20);
    expect(new Set(plan.cameOff.map((g) => g.path))).toEqual(
      new Set(plan.clashes.map((c) => c.atPath)),
    );
    expect(resolveBuild(ctx.tree, plan.attachments, ctx.parts).conflicts).toEqual([]);
  });

  it("groups a part lost from one that moved across on its own", () => {
    // `new` blocks the grandchild's slot: the child moves across, the grandchild does not.
    const child = ["child", [{ nameId: "c", id: "s-c", items: ["grand"] }]] as const;
    const tree = tinyTree("w", [
      {
        nameId: "a",
        items: [
          ["old", [{ nameId: "b", items: [child] }]],
          ["new", [{ nameId: "b", items: ["child"] }]],
        ],
      },
    ]);
    const parts = new Map([
      ["old", fields()],
      ["new", fields({ conflictingSlotIds: ["s-c"] })],
      ["child", fields()],
      ["grand", fields()],
    ]);
    const plan = planned(
      planSwap(
        { a: "old", "a/b": "child", "a/b/c": "grand" },
        { path: "a", itemId: "new" },
        {
          tree,
          parts,
        },
      ),
    );
    expect(plan.attachments).toEqual({ a: "new", "a/b": "child" });
    expect(plan.cameOff).toEqual([
      { path: "a", itemId: "old", under: {} },
      { path: "a/b/c", itemId: "grand", under: {} },
    ]);
    expect(plan.moved).toEqual(["a/b"]);
  });

  it("refuses a part that clashes with one it would sit on", () => {
    const tree = tinyTree("w", [
      { nameId: "a", items: [["base", [{ nameId: "b", items: ["bad"] }]]] },
    ]);
    const parts = new Map([
      ["base", fields()],
      ["bad", fields({ conflictingItems: ["base"] })],
    ]);
    expect(planSwap({ a: "base" }, { path: "a/b", itemId: "bad" }, { tree, parts })).toEqual({
      ok: false,
      reason: "clashes-with-parent",
      clashes: [{ kind: "item", withItemId: "base", atPath: "a" }],
    });
  });

  it("accounts for every part in every swap the captured M4A1 presets allow", async () => {
    const { snapshot, ctx } = await m4a1();
    let swaps = 0;
    let lossy = 0;
    for (const preset of snapshot.presets[M4A1]!) {
      const before = { ...preset.attachments };
      for (const slot of visibleSlots(ctx.tree, before)) {
        for (const itemId of slot.allowedItemIds) {
          if (!ctx.parts.has(itemId) || before[slot.path] === itemId) continue;
          const plan = planSwap(before, { path: slot.path, itemId }, ctx);
          const label = `${preset.id} ${slot.path} ${itemId}`;
          if (!plan.ok) continue;
          swaps++;
          const off = flat(plan.cameOff);
          if (Object.keys(off).length > 1) lossy++;
          for (const [path, id] of Object.entries(before)) {
            expect(plan.attachments[path] === id ? "kept" : off[path], label).toBe(
              plan.attachments[path] === id ? "kept" : id,
            );
          }
          const after = { tree: ctx.tree, attachments: plan.attachments, parts: ctx.parts };
          expect(conflictsWith(after, { itemId, path: slot.path }), label).toEqual([]);
        }
      }
    }
    expect(swaps).toBeGreaterThan(40);
    expect(lossy).toBeGreaterThan(0);
  });
});
