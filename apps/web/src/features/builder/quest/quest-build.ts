import {
  adaptMod,
  resolveBuild,
  type PriceGate,
  type PricedPreset,
  type QuestBuild,
} from "@tarkov/data";
import type { BuildLimit, FindBuildInput } from "@tarkov/optimizer";
import { adaptWeapon } from "../../data-adapters/adapters.js";
import type { BenchParts } from "../bench/swap-options.js";

/** Upstream's part types: id → the parts of that type. */
type PartTypes = Readonly<Record<string, { readonly partIds: readonly string[] }>>;

/**
 * What the solver is asked for: a build of the bench's gun that passes `build`, as far as its
 * parts and figures can tell. Upstream only ever asks for a longest sight range, never a
 * shortest, and one the gun's own sights reach needs no part.
 */
export function questBuildInput(
  build: QuestBuild,
  partTypes: PartTypes,
  { weapon, tree, parts }: BenchParts,
  presets: readonly PricedPreset[],
  gate: PriceGate,
): FindBuildInput {
  const catalog = [...parts.values()];
  const idsWhere = (has: (part: (typeof catalog)[number]) => boolean) =>
    new Set(catalog.filter(has).map((p) => p.id));
  const needs: ReadonlySet<string>[] = [
    ...build.parts.map((id) => new Set([id])),
    ...build.partTypes.map((id) => new Set(partTypes[id]?.partIds ?? [])),
  ];
  const limits: BuildLimit[] = [];
  const gun = adaptWeapon(weapon);
  for (const { stat, compare, value } of build.limits) {
    if (stat === "ergonomics" || stat === "recoil" || stat === "weight") {
      limits.push({ stat, compare, value });
    } else if (stat === "effectiveDistance" && gun.sightingRange < value) {
      needs.push(idsWhere((p) => (adaptMod(p).sightingRange ?? 0) >= value));
    } else if (stat === "magazineCapacity") {
      needs.push(
        idsWhere(
          ({ properties: p }) =>
            p.propertiesType === "ItemPropertiesMagazine" &&
            (compare === ">=" ? p.capacity >= value : p.capacity <= value),
        ),
      );
    }
  }
  return {
    weapon: gun,
    weaponItem: weapon,
    presets,
    slotTree: tree,
    parts: catalog,
    profile: gate,
    needs,
    limits,
  };
}

/** The parts on a build the solver found. */
export function partsOn(attachments: Readonly<Record<string, string>>, bench: BenchParts) {
  return resolveBuild(bench.tree, attachments, bench.parts).placed.map((p) => p.part);
}
