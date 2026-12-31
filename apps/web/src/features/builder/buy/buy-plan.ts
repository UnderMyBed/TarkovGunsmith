import {
  itemAvailability,
  presetAvailability,
  weaponPaths,
  type AttachablePart,
  type ItemAvailability,
  type PriceGate,
  type PricedPreset,
  type WeaponListItem,
} from "@tarkov/data";
import { priceBench } from "../bench/bench-price.js";

/**
 * What the player has ticked off, and the way of buying the gun the list keeps to since the
 * first tick. Parts are counted by item, not by slot, so a part moved to another slot is still
 * bought, and one taken off and put back is too.
 */
export interface Bought {
  readonly weaponId: string;
  /** The preset the gun is bought as, or `null` for the gun on its own. */
  readonly presetId: string | null;
  readonly gun: boolean;
  /** Item id → how many are bought. Never 0. */
  readonly parts: Readonly<Record<string, number>>;
}

/** One line of the list: every copy of a part that does not come with the gun. */
export interface BuyRow {
  readonly itemId: string;
  readonly count: number;
  /** How many of them are ticked off: the row is ticked when it is all of them. */
  readonly have: number;
  readonly availability: ItemAvailability;
}

export interface BuyPlan {
  readonly gun: {
    readonly presetId: string | null;
    readonly availability: ItemAvailability;
    readonly bought: boolean;
  };
  /** Parts that come with the gun, one entry per kind. */
  readonly included: readonly { readonly itemId: string; readonly count: number }[];
  readonly rows: readonly BuyRow[];
  /** What everything not ticked costs, as far as prices are known. */
  readonly leftRUB: number;
  /** Not ticked, for sale, and at no known price. Holds the gun's id when that is one. */
  readonly unpriced: readonly string[];
  /** Not ticked, and not for sale to the player. Holds the gun's id when that is one. */
  readonly blocked: readonly string[];
}

export interface BuyInput {
  readonly gate: PriceGate;
  readonly weapon: WeaponListItem;
  /** The parts on the gun, one entry per filled slot. */
  readonly parts: readonly AttachablePart[];
  readonly presets: readonly PricedPreset[];
}

/** A way that is only cheaper has to save this much before the list offers it: prices move all day. */
export const WORTH_SWITCHING_RUB = 1000;

/** How `presetId` sells the gun to the player, or why it does not. */
function gunAvailability({ gate, weapon, presets }: BuyInput, presetId: string | null) {
  const path = weaponPaths(gate, weapon, presets).find((p) => p.presetId === presetId);
  if (path !== undefined) return path.availability;
  const preset = presets.find((p) => p.id === presetId);
  return preset === undefined ? itemAvailability(weapon, gate) : presetAvailability(preset, gate);
}

/** The list for buying the gun as `presetId`, whatever that costs. */
function planVia(input: BuyInput, presetId: string | null, bought: Bought | null): BuyPlan {
  const { gate, weapon, parts, presets } = input;
  const comesWith = new Map<string, number>();
  for (const id of Object.values(presets.find((p) => p.id === presetId)?.attachments ?? {})) {
    comesWith.set(id, (comesWith.get(id) ?? 0) + 1);
  }
  const fitted = new Map<string, { part: AttachablePart; count: number }>();
  for (const part of parts) {
    fitted.set(part.id, { part, count: (fitted.get(part.id)?.count ?? 0) + 1 });
  }

  const gun = {
    presetId,
    availability: gunAvailability(input, presetId),
    bought: bought?.gun === true,
  };
  const included: { itemId: string; count: number }[] = [];
  const rows: BuyRow[] = [];
  const unpriced: string[] = [];
  const blocked: string[] = [];
  let leftRUB = 0;
  const owe = (id: string, availability: ItemAvailability, count: number) => {
    if (count === 0) return;
    if (!availability.available) blocked.push(id);
    else if (availability.priceRUB === null) unpriced.push(id);
    else leftRUB += availability.priceRUB * count;
  };
  owe(weapon.id, gun.availability, gun.bought ? 0 : 1);
  for (const [itemId, { part, count }] of fitted) {
    // A copy already bought is not one the gun has to bring.
    const have = Math.min(bought?.parts[itemId] ?? 0, count);
    const withGun = Math.min(comesWith.get(itemId) ?? 0, count - have);
    if (withGun > 0) included.push({ itemId, count: withGun });
    if (withGun === count) continue;
    const availability = itemAvailability(part, gate);
    rows.push({ itemId, count: count - withGun, have, availability });
    owe(itemId, availability, count - withGun - have);
  }
  return { gun, included, rows, leftRUB, unpriced, blocked };
}

/** How many copies of each thing the plan leaves the player without. */
function lacking(plan: BuyPlan): ReadonlyMap<string, number> {
  const short = new Map<string, number>();
  for (const { itemId, count, have, availability } of plan.rows) {
    if (!availability.available && have < count) short.set(itemId, count - have);
  }
  return short;
}

const total = (counts: ReadonlyMap<string, number>) =>
  [...counts.values()].reduce((n, count) => n + count, 0);

/** Another way to buy the gun that is better in every respect it is offered for. */
export interface BetterWay {
  readonly presetId: string | null;
  /** Parts the player can't buy that come with this gun. */
  readonly gets: readonly string[];
  /** What it saves; below 0, what it costs on top. `null` when a price on either is not known. */
  readonly savesRUB: number | null;
}

/**
 * Another way that gets the player more of the build, or the same for less. Never one that leaves
 * them without something the current plan gets them.
 */
function betterWay(input: BuyInput, plan: BuyPlan, bought: Bought): BetterWay | null {
  const { gate, weapon, presets } = input;
  const now = lacking(plan);
  let best: (BetterWay & { readonly copies: number }) | null = null;
  for (const { presetId } of weaponPaths(gate, weapon, presets)) {
    const other = planVia(input, presetId, bought);
    const then = lacking(other);
    if ([...then].some(([id, count]) => count > (now.get(id) ?? 0))) continue;
    const gets = [...now].filter(([id, count]) => count > (then.get(id) ?? 0)).map(([id]) => id);
    const known = plan.unpriced.length === 0 && other.unpriced.length === 0;
    const savesRUB = known ? plan.leftRUB - other.leftRUB : null;
    if (gets.length === 0 && (savesRUB ?? 0) < WORTH_SWITCHING_RUB) continue;
    const copies = total(now) - total(then);
    if (
      best === null ||
      copies > best.copies ||
      (copies === best.copies && (savesRUB ?? -Infinity) > (best.savesRUB ?? -Infinity))
    ) {
      best = { presetId, gets, savesRUB, copies };
    }
  }
  return best === null
    ? null
    : { presetId: best.presetId, gets: best.gets, savesRUB: best.savesRUB };
}

/**
 * How the player would buy a gun nothing sells them yet: the preset its nearest offer is for. The
 * gun's own flea listing is its default preset's, not the bare gun's.
 */
function wayToCome({ gate, weapon, presets }: BuyInput): string | null {
  const a = itemAvailability(weapon, gate);
  if ("preset" in a && a.preset !== null) return a.preset.id;
  const stock = presets.find((p) => p.isDefault);
  if (stock === undefined || a.available || !a.reason.startsWith("flea")) return null;
  const own = presetAvailability(stock, gate);
  return !own.available && own.reason === a.reason ? stock.id : null;
}

/** The way that leaves the player without the fewest parts, then costs least from here. */
function bestWay(input: BuyInput, bought: Bought | null): string | null {
  const { gate, weapon, parts, presets } = input;
  const paths = weaponPaths(gate, weapon, presets);
  if (paths.length === 0) return wayToCome(input);
  if (bought === null) {
    // The stats strip's own choice, so the two always agree.
    const { price } = priceBench(gate, weapon, parts, presets);
    if (price.status !== "unobtainable") return price.presetId;
  }
  const plans = paths.map((p) => planVia(input, p.presetId, bought));
  plans.sort(
    (a, b) =>
      total(lacking(a)) - total(lacking(b)) ||
      a.unpriced.length - b.unpriced.length ||
      a.leftRUB - b.leftRUB,
  );
  return plans[0]!.gun.presetId;
}

/**
 * What to buy for a build, and what is left to spend. With nothing ticked it is the cheapest way,
 * priced as {@link priceBench} prices the build. From the first tick it keeps to the way of
 * buying the gun that was shown then, as long as that is still open to the player or the gun is
 * already bought, and names a better way instead of switching to it.
 */
export function buyPlan(
  input: BuyInput,
  ticks: Bought | null,
): { readonly plan: BuyPlan; readonly better: BetterWay | null } {
  const { gate, weapon, presets } = input;
  const bought = ticks?.weaponId === weapon.id ? ticks : null;
  const keeps =
    bought !== null &&
    (bought.gun || weaponPaths(gate, weapon, presets).some((p) => p.presetId === bought.presetId));
  if (!keeps) return { plan: planVia(input, bestWay(input, bought), bought), better: null };
  const plan = planVia(input, bought.presetId, bought);
  return { plan, better: bought.gun ? null : betterWay(input, plan, bought) };
}

/** `null` once nothing is ticked: the list is then free to find the cheapest way again. */
function kept(next: Bought): Bought | null {
  return next.gun || Object.keys(next.parts).length > 0 ? next : null;
}

const ticksFor = (ticks: Bought | null, weaponId: string, plan: BuyPlan): Bought => ({
  weaponId,
  presetId: plan.gun.presetId,
  gun: false,
  ...(ticks?.weaponId === weaponId ? { gun: ticks.gun, parts: ticks.parts } : { parts: {} }),
});

/** Tick the gun off, or put it back on the list. */
export function tickGun(ticks: Bought | null, weaponId: string, plan: BuyPlan, on: boolean) {
  return kept({ ...ticksFor(ticks, weaponId, plan), gun: on });
}

/** Tick every copy in `row` off, or put them all back on the list. */
export function tickRow(
  ticks: Bought | null,
  weaponId: string,
  plan: BuyPlan,
  row: BuyRow,
  on: boolean,
) {
  const base = ticksFor(ticks, weaponId, plan);
  const { [row.itemId]: before = 0, ...rest } = base.parts;
  const parts = on ? { ...rest, [row.itemId]: Math.max(before, row.count) } : rest;
  return kept({ ...base, parts });
}
