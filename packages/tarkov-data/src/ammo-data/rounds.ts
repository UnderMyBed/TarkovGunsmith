import { isProfileTrader } from "../queries/traders.js";
import { propertiesTypeOf } from "../snapshot/records.js";

/** Signal flares: typed as ammo, and no gun fires them at anybody. */
const FLARE_CALIBER = "Caliber26x75";

/** The ids of every round the site shows: all ammo but the signal flares. */
export function roundIds(items: Readonly<Record<string, unknown>>): Set<string> {
  return new Set(
    Object.keys(items).filter((id) => {
      const raw = items[id];
      if (propertiesTypeOf(raw) !== "ItemPropertiesAmmo") return false;
      return (raw as { properties: { caliber?: unknown } }).properties.caliber !== FLARE_CALIBER;
    }),
  );
}

/**
 * Whether a profile can say a source of a round is open: a cash offer or barter of a trader
 * whose level it records. The quest behind such a source is one a player must be able to mark
 * done, so the Builder snapshot lists it. Crafts are out: a profile holds no hideout levels.
 */
export function opensToProfile(source: {
  readonly kind: "cash" | "barter" | "craft";
  readonly seller: string;
}): boolean {
  return source.kind !== "craft" && isProfileTrader({ normalizedName: source.seller });
}
