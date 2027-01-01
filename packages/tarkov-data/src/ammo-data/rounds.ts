import { isProfileTrader } from "../queries/traders.js";
import { propertiesTypeOf } from "../snapshot/records.js";

/** Signal flares: typed as ammo, and no gun fires them at anybody. */
const FLARE_CALIBER = "Caliber26x75";

/** The RShG-2's rocket: the one ammo item upstream publishes without figures. */
const UNPUBLISHED_ROUND = "67446fdd752be02c220f27b3";

/**
 * The ids of ammo that should have figures and has no `properties`. {@link roundIds} cannot tell
 * such an item is a round, so it would go missing unsaid. Ammo boxes never have any.
 */
export function ammoWithoutFigures(items: Readonly<Record<string, unknown>>): string[] {
  return Object.keys(items).filter((id) => {
    const { types, properties } = (items[id] ?? {}) as { types?: unknown; properties?: unknown };
    if (id === UNPUBLISHED_ROUND || (properties ?? null) !== null) return false;
    return Array.isArray(types) && types.includes("ammo") && !types.includes("ammoBox");
  });
}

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
