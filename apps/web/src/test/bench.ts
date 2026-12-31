import {
  itemAvailability,
  snapshotPartCatalog,
  snapshotWeaponList,
  snapshotWeaponPresets,
  snapshotWeaponTree,
  type ItemAvailability,
  type PriceGate,
  type PricedPreset,
} from "@tarkov/data";
import type { BenchParts } from "../features/builder/bench/swap-options.js";
import { capturedBuilderData } from "./captured-data.js";

/** One captured gun as the bench's rules read it, priced from the captures. */
export async function capturedBench(weaponId: string): Promise<{
  bench: BenchParts;
  presets: readonly PricedPreset[];
  availabilityUnder: (gate: PriceGate) => (itemId: string) => ItemAvailability;
  nameOf: (itemId: string) => string;
}> {
  const { snapshot, prices } = await capturedBuilderData();
  const weapon = snapshotWeaponList(snapshot, prices.prices).find((w) => w.id === weaponId)!;
  const parts = new Map(snapshotPartCatalog(snapshot, prices.prices).map((p) => [p.id, p]));
  return {
    bench: { weapon, parts, tree: snapshotWeaponTree(snapshot, weaponId) },
    presets: snapshotWeaponPresets(snapshot, prices.prices)[weaponId] ?? [],
    availabilityUnder: (gate) => (id) =>
      itemAvailability(id === weaponId ? weapon : parts.get(id)!, gate),
    nameOf: (id) => parts.get(id)?.shortName ?? id,
  };
}
