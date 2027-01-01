import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import {
  adaptWeapon,
  buildBuilderSnapshot,
  snapshotPartCatalog,
  snapshotWeaponList,
  snapshotWeaponPresets,
  snapshotWeaponTree,
  type AttachablePart,
  type SnapshotDocuments,
} from "@tarkov/data";
import type * as Frontier from "./frontier.js";
import { leastRecoil } from "./least-recoil.js";

/* How much work a run takes, as pairs of points looked at: the same on every machine. */

const work = vi.hoisted(() => ({ pairs: 0 }));
vi.mock("./frontier.js", async (original) => {
  const real = await original<typeof Frontier>();
  const combine: typeof real.combine = (as, bs, ...rest) => {
    work.pairs += as.length * bs.length;
    return real.combine(as, bs, ...rest);
  };
  return { ...real, combine };
});

const fixture = JSON.parse(
  readFileSync(new URL("./__fixtures__/goldens.json", import.meta.url), "utf8"),
) as { documents: SnapshotDocuments };
const { snapshot, prices } = buildBuilderSnapshot(fixture.documents, "fixtures");
const parts = snapshotPartCatalog(snapshot, prices.prices);
const m4a1 = snapshotWeaponList(snapshot, prices.prices).find((w) => w.shortName === "M4A1")!;

const setOf = (meets: (part: AttachablePart) => boolean) =>
  new Set(parts.filter(meets).map((p) => p.id));

it("finds 14 levels of an M4A1 with four must-haves in few pairings", () => {
  const needs = [
    setOf((p) => p.types.includes("suppressor")),
    setOf((p) => /foregrip/i.test(p.name)),
    setOf((p) => p.properties.propertiesType === "ItemPropertiesScope"),
    setOf((p) => p.properties.propertiesType === "ItemPropertiesMagazine"),
  ];
  for (const need of needs) expect(need.size).toBeGreaterThan(10);
  const at = leastRecoil({
    weapon: adaptWeapon(m4a1),
    weaponItem: m4a1,
    presets: snapshotWeaponPresets(snapshot, prices.prices)[m4a1.id]!,
    slotTree: snapshotWeaponTree(snapshot, m4a1.id),
    parts,
    constraints: { profile: null, pinnedSlots: new Map(), needs },
    timeoutMs: 60_000,
  });
  const pairsAt = (minErgonomics: number) => {
    work.pairs = 0;
    expect(at(minErgonomics).ok).toBe(true);
    return work.pairs;
  };
  const levels = Array.from({ length: 14 }, (_, i) => 7 * (i + 1));
  const pairs = levels.map(pairsAt);
  // 46.9 million. Keeping points that can no longer meet a must-have takes 2.5 times as many,
  // trying every way to buy the gun at each step 4 times, and forbidding clashing parts one at a
  // time does not finish.
  expect(pairs.reduce((sum, n) => sum + n)).toBeLessThan(53e6);
  // What does not depend on the level is worked out once.
  expect(pairsAt(levels[0]!)).toBeLessThan(pairs[0]!);
}, 120_000);
