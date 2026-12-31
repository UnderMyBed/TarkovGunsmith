import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../__test-utils__/fixture-snapshot.js";
import { tinyTree } from "../__test-utils__/tiny-tree.js";
import type { ConflictFields } from "../conflicts.js";
import { visibleSlots } from "../queries/slot-graph.js";
import { snapshotPartsById, snapshotWeaponTree } from "../snapshot/views.js";
import { toBuildPayload, type BuildContext } from "./reducer.js";
import {
  applyWorkbenchAction,
  planRefit,
  toWorkbench,
  TRAY_SIZE,
  type Workbench,
  type WorkbenchAction,
} from "./workbench.js";

const M4A1 = "5447a9cd4bdc2dbd208b4567";

/**
 * Three rails for one slot: `long` takes a grip and a light, the others a grip only. `bulky`
 * clashes with `sight`, and `fat-grip` with the `bulky` rail it would sit on.
 */
const tree = tinyTree("w", [
  {
    nameId: "rail",
    items: [
      [
        "long",
        [
          { nameId: "grip", items: ["grip", "grip2"] },
          { nameId: "light", items: ["light"] },
        ],
      ],
      ["short", [{ nameId: "grip", items: ["grip", "grip2"] }]],
      ["bulky", [{ nameId: "grip", items: ["grip", "fat-grip"] }]],
    ],
  },
  { nameId: "sight", items: ["sight", "sight2"] },
  { nameId: "sight_rear", items: ["sight"] },
]);
const none: ConflictFields = { conflictingItems: [], conflictingSlotIds: [] };
const parts = new Map<string, ConflictFields>(
  ["long", "short", "bulky", "grip", "grip2", "fat-grip", "light", "sight", "sight2"].map((id) => [
    id,
    none,
  ]),
);
parts.set("bulky", { ...none, conflictingItems: ["sight"] });
parts.set("fat-grip", { ...none, conflictingItems: ["bulky"] });
const ctx: BuildContext = { tree, parts };

const FULL = { rail: "long", "rail/grip": "grip", "rail/light": "light", sight: "sight" };
const bench = (attachments: Record<string, string>, over: Partial<Workbench> = {}): Workbench => ({
  ...toWorkbench({ weaponId: "w", attachments, orphaned: [] }),
  ...over,
});
const run = (state: Workbench, ...actions: WorkbenchAction[]) =>
  actions.reduce((s, a) => applyWorkbenchAction(s, a, ctx), state);

describe("the tray", () => {
  it("keeps nothing after a straight swap", () => {
    const s = run(bench(FULL), { type: "fit", path: "sight", itemId: "sight2" });
    expect(s.attachments).toEqual({ ...FULL, sight: "sight2" });
    expect(s.aside).toEqual([]);
  });

  it("takes the replaced part too once anything else comes off, and brings it all back", () => {
    const s = run(bench(FULL), { type: "fit", path: "rail", itemId: "bulky" });
    expect(s.attachments).toEqual({ rail: "bulky", "rail/grip": "grip" });
    expect(s.aside).toEqual([
      { path: "rail", itemId: "long", under: { light: "light" } },
      { path: "sight", itemId: "sight", under: {} },
    ]);
    const back = run(s, { type: "refit", index: 0 }, { type: "refit", index: 0 });
    expect(back.attachments).toEqual(FULL);
    expect(back.aside).toEqual([]);
  });

  it("keeps a part taken off by hand with what was on it, newest first", () => {
    const s = run(
      bench(FULL),
      { type: "takeOff", path: "sight" },
      { type: "takeOff", path: "rail" },
    );
    expect(s.attachments).toEqual({});
    expect(s.aside).toEqual([
      { path: "rail", itemId: "long", under: { grip: "grip", light: "light" } },
      { path: "sight", itemId: "sight", under: {} },
    ]);
    expect(run(s, { type: "refit", index: 0 }).attachments).toEqual({
      rail: "long",
      "rail/grip": "grip",
      "rail/light": "light",
    });
    expect(run(s, { type: "clearAside" }).aside).toEqual([]);
  });

  it("lets go of the oldest part once it is full", () => {
    const old = Array.from({ length: TRAY_SIZE }, (_, i) => ({
      path: "rail",
      itemId: `old-${i}`,
      under: {},
    }));
    const s = run(bench(FULL, { aside: old }), { type: "takeOff", path: "sight" });
    expect(s.aside).toHaveLength(TRAY_SIZE);
    expect(s.aside[0]).toMatchObject({ itemId: "sight" });
    expect(s.aside.at(-1)).toMatchObject({ itemId: `old-${TRAY_SIZE - 2}` });
  });

  it("puts back a part's own parts ahead of those on what it replaces", () => {
    const aside = [{ path: "rail", itemId: "long", under: { grip: "grip" } }];
    const s = run(bench({ rail: "short", "rail/grip": "grip2" }, { aside }), {
      type: "refit",
      index: 0,
    });
    expect(s.attachments).toEqual({ rail: "long", "rail/grip": "grip" });
    expect(s.aside).toEqual([{ path: "rail", itemId: "short", under: { grip: "grip2" } }]);
  });

  it("brings everything back in tray order when the clashing part came first in the build", () => {
    const start = { sight: "sight", rail: "long", "rail/grip": "grip", "rail/light": "light" };
    const s = run(bench(start), { type: "fit", path: "rail", itemId: "bulky" });
    expect(s.aside.map((p) => p.path)).toEqual(["rail", "sight"]);
    const back = run(s, { type: "refit", index: 0 }, { type: "refit", index: 0 });
    expect(back.attachments).toEqual(start);
    expect(back.aside).toEqual([]);
  });

  it("uses another slot, or stays in the tray, when the same part is already back", () => {
    const sight = { path: "sight", itemId: "sight", under: {} };
    const s = bench({ sight: "sight" }, { aside: [sight, sight] });
    const both = run(s, { type: "refit", index: 0 });
    expect(both).toEqual(bench({ sight: "sight", sight_rear: "sight" }, { aside: [sight] }));
    expect(planRefit(both, sight, ctx)).toEqual({ ok: false, reason: "no-slot" });
  });

  it("puts what was on a part back when the part itself is already there", () => {
    const aside = [{ path: "rail", itemId: "long", under: { grip: "grip" } }];
    expect(run(bench({ rail: "long" }, { aside }), { type: "refit", index: 0 })).toEqual(
      bench({ rail: "long", "rail/grip": "grip" }),
    );
  });

  it("takes off one copy of a part fitted twice and leaves the other", () => {
    const s = run(bench({ sight: "sight", sight_rear: "sight" }), {
      type: "takeOff",
      path: "sight",
    });
    expect(s.attachments).toEqual({ sight_rear: "sight" });
    expect(s.aside).toEqual([{ path: "sight", itemId: "sight", under: {} }]);
  });

  it("refits to an open slot when the old one is gone", () => {
    const sight = { path: "gone/sight", itemId: "sight", under: {} };
    const s = bench({ sight: "sight2" }, { aside: [sight] });
    expect(planRefit(s, sight, ctx)).toMatchObject({ ok: true, path: "sight_rear" });
    expect(run(s, { type: "refit", index: 0 })).toEqual(
      bench({ sight: "sight2", sight_rear: "sight" }),
    );
  });

  it("leaves in the tray what no longer fits on the part", () => {
    const aside = [{ path: "rail", itemId: "short", under: { grip: "grip", light: "light" } }];
    expect(run(bench({}, { aside }), { type: "refit", index: 0 })).toEqual(
      bench(
        { rail: "short", "rail/grip": "grip" },
        { aside: [{ path: "rail/light", itemId: "light", under: {} }] },
      ),
    );
  });

  it("says why a part cannot go back, and refuses to put it there", () => {
    const noSlot = { path: "rail/light", itemId: "light", under: {} };
    const gone = { path: "sight", itemId: "removed-upstream", under: {} };
    const blocked = { path: "rail/grip", itemId: "fat-grip", under: {} };
    const s = bench({ rail: "bulky" }, { aside: [noSlot, gone, blocked] });
    expect(planRefit(s, noSlot, ctx)).toEqual({ ok: false, reason: "no-slot" });
    expect(planRefit(s, gone, ctx)).toEqual({ ok: false, reason: "no-slot" });
    expect(planRefit(s, blocked, ctx)).toEqual({ ok: false, reason: "clashes-with-parent" });
    expect(() => run(s, { type: "refit", index: 0 })).toThrow(/no-slot/);
    expect(() => run(s, { type: "refit", index: 9 })).toThrow(/Nothing set aside/);
  });

  it("refuses a part that clashes with what it would sit on", () => {
    expect(() =>
      run(bench({ rail: "bulky" }), { type: "fit", path: "rail/grip", itemId: "fat-grip" }),
    ).toThrow(/clashes with bulky/);
  });

  it("brings back every part after every swap the captured M4A1 presets allow", async () => {
    const { snapshot } = await fixtureSnapshot();
    const real: BuildContext = {
      tree: snapshotWeaponTree(snapshot, M4A1),
      parts: snapshotPartsById(snapshot),
    };
    let restored = 0;
    for (const preset of snapshot.presets[M4A1]!) {
      const start = toWorkbench({
        weaponId: M4A1,
        attachments: { ...preset.attachments },
        orphaned: [],
      });
      for (const slot of visibleSlots(real.tree, start.attachments)) {
        for (const itemId of slot.allowedItemIds) {
          if (!real.parts.has(itemId)) continue;
          let s: Workbench;
          try {
            s = applyWorkbenchAction(start, { type: "fit", path: slot.path, itemId }, real);
          } catch {
            continue;
          }
          if (s.aside.length === 0) continue;
          // Each refit takes one entry; what it takes off in turn is the part just tried.
          for (let i = s.aside.length; i > 0; i--) {
            s = applyWorkbenchAction(s, { type: "refit", index: s.aside.length - i }, real);
          }
          expect(s.attachments, `${preset.id} ${slot.path} ${itemId}`).toMatchObject(
            start.attachments,
          );
          restored++;
        }
      }
    }
    expect(restored).toBeGreaterThan(5);
  });
});

describe("locks", () => {
  it("lock and unlock a fitted part, and only a fitted one", () => {
    const locked = run(bench(FULL), { type: "toggleLock", path: "sight" });
    expect(locked.locked).toEqual(["sight"]);
    expect(run(locked, { type: "toggleLock", path: "sight" }).locked).toEqual([]);
    expect(() => run(bench(FULL), { type: "toggleLock", path: "sight_rear" })).toThrow(
      /Nothing to lock/,
    );
  });

  it("lock and unlock several parts as one step", () => {
    const paths = ["sight", "rail", "rail", "sight_rear"];
    const s = bench(FULL, { locked: ["rail/grip"] });
    const all = run(s, { type: "setLocks", paths, locked: true });
    expect(all.locked).toEqual(["rail/grip", "sight", "rail"]);
    expect(run(all, { type: "setLocks", paths, locked: true })).toBe(all);
    expect(run(all, { type: "setLocks", paths, locked: false }).locked).toEqual(["rail/grip"]);
  });

  it("stay with a part that moves across, and go with one that comes off", () => {
    const s = bench(FULL, { locked: ["rail", "rail/grip", "rail/light"] });
    expect(run(s, { type: "fit", path: "rail", itemId: "short" }).locked).toEqual(["rail/grip"]);
  });
});

describe("whole-build changes", () => {
  it("an action that changes nothing returns the same state, so undo gains no step", () => {
    const s = bench(FULL, { locked: ["rail"] });
    for (const action of [
      { type: "fit", path: "rail", itemId: "long" },
      { type: "takeOff", path: "sight_rear" },
      { type: "clearAside" },
      { type: "replaceAll", attachments: { ...FULL } },
      { type: "dismissOrphaned" },
    ] as const) {
      expect(run(s, action), action.type).toBe(s);
    }
  });

  it("replacing every part keeps the tray, and the locks whose part stays", () => {
    const aside = [{ path: "sight", itemId: "sight", under: {} }];
    const s = bench(FULL, { aside, locked: ["rail", "sight"] });
    expect(run(s, { type: "replaceAll", attachments: { rail: "long", sight: "sight2" } })).toEqual(
      bench({ rail: "long", sight: "sight2" }, { aside, locked: ["rail"] }),
    );
  });

  it("a new weapon clears the tray and the locks, without needing its tree", () => {
    const s = bench(FULL, { aside: [{ path: "x", itemId: "grip", under: {} }], locked: ["rail"] });
    expect(
      applyWorkbenchAction(s, { type: "changeWeapon", weaponId: "w2", seed: { a: "b" } }, null),
    ).toEqual({ weaponId: "w2", attachments: { a: "b" }, orphaned: [], locked: [], aside: [] });
  });

  it("dismissing orphans touches nothing else", () => {
    const s = bench(FULL, { orphaned: ["old"], locked: ["rail"] });
    expect(run(s, { type: "dismissOrphaned" })).toEqual(bench(FULL, { locked: ["rail"] }));
  });

  it("a share payload carries neither the tray nor the locks", () => {
    const s = bench(FULL, { aside: [{ path: "x", itemId: "grip", under: {} }], locked: ["rail"] });
    const payload = toBuildPayload(s);
    expect(payload).not.toHaveProperty("aside");
    expect(payload).not.toHaveProperty("locked");
  });
});
