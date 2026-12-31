import { beforeAll, describe, expect, it } from "vitest";
import {
  adaptMod,
  mountedMagazine,
  partsById,
  resolveBuild,
  snapshotPartCatalog,
  snapshotWeaponList,
  snapshotWeaponPresets,
  snapshotWeaponTree,
  type BuilderPrices,
  type BuilderSnapshot,
} from "@tarkov/data";
import { weaponSpec } from "@tarkov/ballistics";
import { findBuild } from "@tarkov/optimizer";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE } from "../../../test/m4a1-24.js";
import { adaptWeapon } from "../../data-adapters/adapters.js";
import { partsOn, questBuildInput } from "./quest-build.js";
import { questChecks } from "./quest-check.js";

let snapshot: BuilderSnapshot;
let prices: BuilderPrices;
beforeAll(async () => {
  ({ snapshot, prices } = await capturedBuilderData());
});

describe("questBuildInput", () => {
  // The panel's own check decides whether what the solver gives back passes. The timeout is headroom for coverage on a slow
  // runner; the search itself is given less, and answers with the best it has by then.
  it("asks for a build that passes, for every gun the captured Gunsmith quests ask for", () => {
    const { quests, partTypes } = snapshot.gunsmith;
    const parts = partsById(snapshotPartCatalog(snapshot, prices.prices));
    const weapons = snapshotWeaponList(snapshot, prices.prices);
    const presets = snapshotWeaponPresets(snapshot, prices.prices);
    let asked = 0;
    for (const quest of quests) {
      for (const build of quest.builds) {
        const weapon = weapons.find((w) => w.id === build.weaponId)!;
        const bench = { weapon, parts, tree: snapshotWeaponTree(snapshot, weapon.id) };
        const input = questBuildInput(
          build,
          partTypes,
          bench,
          presets[weapon.id] ?? [],
          LL2_PROFILE,
        );
        const result = findBuild({ ...input, timeoutMs: 3000 });
        const label = `${quest.normalizedName}, ${weapon.shortName}`;
        expect(result, label).toHaveProperty("ok", true);
        if (!result.ok) continue;
        const resolved = resolveBuild(bench.tree, result.attachments, parts);
        expect([resolved.conflicts, resolved.missingRequired, resolved.orphaned], label).toEqual([
          [],
          [],
          [],
        ]);
        const on = partsOn(result.attachments, bench);
        const checks = questChecks(
          build,
          {
            spec: weaponSpec(adaptWeapon(weapon), on.map(adaptMod)),
            partIds: new Set(on.map((p) => p.id)),
            magazine: mountedMagazine(resolved.placed)?.capacity ?? null,
          },
          partTypes,
          (id) => id,
        );
        expect(
          checks.filter((c) => !c.passes),
          label,
        ).toEqual([]);
        asked++;
      }
    }
    expect(asked).toBeGreaterThan(1);
  }, 120_000);
});
