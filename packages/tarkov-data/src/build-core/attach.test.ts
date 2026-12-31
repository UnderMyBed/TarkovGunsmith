import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../__test-utils__/fixture-snapshot.js";
import { tinyTree } from "../__test-utils__/tiny-tree.js";
import { conflictsWith, type ConflictFields } from "../conflicts.js";
import { snapshotPartsById, snapshotWeaponTree } from "../snapshot/views.js";
import type { BuildContext } from "./reducer.js";
import { attach } from "./attach.js";
import { resolveBuild } from "./resolve.js";

const M4A1 = "5447a9cd4bdc2dbd208b4567";
const M4A1_UPPER = "55d355e64bdc2d962f8b4569";
const ADAR_UPPER = "5c0e2f26d174af02a9625114";
const HANDGUARD_ID = "5ae30db85acfc408fb139a05";
const STANAG_MAG = "55d4887d4bdc2d962f8b4570";
const BARREL_10_3 = "55d35ee94bdc2d61338b4568";
const A2_20 = "68a63ac58e1fe612970728f2";
const M4A1_FRONT_SIGHT_GAS_BLOCK = "5ae30e795acfc408fb139a0b";
const COLT_A2_FLASH_HIDER = "544a38634bdc2d58388b4568";
const AX15_4 = "63f4ba71f31d4a33b87bd046";

const BARREL = "mod_reciever/mod_barrel";
const GAS_BLOCK = `${BARREL}/mod_gas_block`;
const MUZZLE = `${BARREL}/mod_muzzle`;
const HANDGUARD = "mod_reciever/mod_handguard";

async function m4a1(): Promise<{ ctx: BuildContext; carbine: Record<string, string> }> {
  const { snapshot } = await fixtureSnapshot();
  return {
    ctx: { tree: snapshotWeaponTree(snapshot, M4A1), parts: snapshotPartsById(snapshot) },
    carbine: { ...snapshot.presets[M4A1]![0]!.attachments },
  };
}

describe("attach", () => {
  it("emptying the upper takes the handguard with it (the #219 report)", async () => {
    const { ctx } = await m4a1();
    let s = attach({}, "mod_reciever", M4A1_UPPER, ctx);
    s = attach(s, HANDGUARD, HANDGUARD_ID, ctx);
    expect(s).toEqual({ mod_reciever: M4A1_UPPER, [HANDGUARD]: HANDGUARD_ID });
    s = attach(s, "mod_reciever", null, ctx);
    expect(s).toEqual({});
  });

  it("re-selecting the fitted part keeps everything beneath it", async () => {
    const { ctx, carbine } = await m4a1();
    const s = attach(carbine, "mod_reciever", M4A1_UPPER, ctx);
    expect(s).toEqual(carbine);
  });

  it("swapping the upper carries over every part the new upper's slots take", async () => {
    const { ctx, carbine } = await m4a1();
    const s = attach(carbine, "mod_reciever", ADAR_UPPER, ctx);
    expect(s).toEqual({ ...carbine, mod_reciever: ADAR_UPPER });
    expect(resolveBuild(ctx.tree, s, ctx.parts).conflicts).toEqual([]);
  });

  it("carries the gas block and muzzle onto an A2 barrel when nothing blocks them", async () => {
    const { ctx } = await m4a1();
    const start = {
      mod_reciever: M4A1_UPPER,
      [BARREL]: BARREL_10_3,
      [GAS_BLOCK]: M4A1_FRONT_SIGHT_GAS_BLOCK,
      [MUZZLE]: COLT_A2_FLASH_HIDER,
    };
    const s = attach(start, BARREL, A2_20, ctx);
    expect(s).toEqual({ ...start, [BARREL]: A2_20 });
  });

  it('drops what an AX-15 4" handguard blocks on the A2, so the clash is prevented (#240)', async () => {
    const { ctx } = await m4a1();
    const start = {
      mod_reciever: M4A1_UPPER,
      [BARREL]: BARREL_10_3,
      [GAS_BLOCK]: M4A1_FRONT_SIGHT_GAS_BLOCK,
      [MUZZLE]: COLT_A2_FLASH_HIDER,
      [HANDGUARD]: AX15_4,
    };
    // Kept blindly, the gas block would sit in a slot the handguard blocks.
    expect(
      conflictsWith(
        { tree: ctx.tree, attachments: { ...start, [BARREL]: A2_20 }, parts: ctx.parts },
        { itemId: AX15_4, path: HANDGUARD },
      ),
    ).not.toEqual([]);

    const s = attach(start, BARREL, A2_20, ctx);
    expect(s).toEqual({
      mod_reciever: M4A1_UPPER,
      [BARREL]: A2_20,
      [HANDGUARD]: AX15_4,
    });
    expect(resolveBuild(ctx.tree, s, ctx.parts).conflicts).toEqual([]);
  });

  it("refuses a path the build does not have, and a part its slot does not take", async () => {
    const { ctx } = await m4a1();
    expect(() => attach({}, HANDGUARD, HANDGUARD_ID, ctx)).toThrow(`No slot at ${HANDGUARD}`);
    expect(() => attach({}, "mod_pistol_grip", STANAG_MAG, ctx)).toThrow(STANAG_MAG);
  });

  it("does not carry a part over beneath itself", () => {
    const tree = tinyTree("w", [
      {
        nameId: "a",
        items: [
          ["p", [{ nameId: "b", items: ["p2"] }]],
          ["p2", [{ nameId: "b", items: ["p2"] }]],
        ],
      },
    ]);
    const none: ConflictFields = { conflictingItems: [], conflictingSlotIds: [] };
    const ctx = {
      tree,
      parts: new Map([
        ["p", none],
        ["p2", none],
      ]),
    };
    const s = attach({ a: "p", "a/b": "p2" }, "a", "p2", ctx);
    expect(s).toEqual({ a: "p2" });
  });
});

describe("attach — no phantom ever survives an edit", () => {
  it("holds over a seeded random walk of attaches on the M4A1", async () => {
    const { ctx, carbine } = await m4a1();
    // A small deterministic LCG: the walk is the same on every run.
    let seed = 219;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    let s = carbine;
    for (let step = 0; step < 400; step++) {
      const slots = resolveBuild(ctx.tree, s, ctx.parts);
      const shown = [...slots.placed.map((p) => p.slot), ...slots.missingRequired];
      const slot = shown[next(shown.length)]!;
      const options = [...slot.allowedItemIds];
      const pick = next(options.length + 1);
      s = attach(s, slot.path, pick === options.length ? null : options[pick]!, ctx);
      const r = resolveBuild(ctx.tree, s, ctx.parts);
      expect(r.orphaned).toEqual([]);
      expect(r.attachments).toEqual(s);
    }
  });
});
