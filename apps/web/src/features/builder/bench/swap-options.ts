import {
  isModLikePart,
  planSwap,
  resolveBuild,
  type AsidePart,
  type AttachablePart,
  type BuildContext,
  type ItemAvailability,
  type PlacedPart,
  type SlotNode,
  type SwapPlanned,
  type WeaponListItem,
} from "@tarkov/data";
import { weaponSpec, type WeaponSpec } from "@tarkov/ballistics";
import { adaptMod, adaptWeapon } from "../../data-adapters/adapters.js";
import { shownErgonomics } from "../ergonomics.js";
import { takesSight } from "./areas.js";

/** The bench as the swap list reads it. */
export interface BenchParts extends BuildContext {
  readonly parts: ReadonlyMap<string, AttachablePart>;
  readonly weapon: WeaponListItem;
}

/** The stats of a build on `weapon`. */
export function specOf(
  { tree, parts, weapon }: BenchParts,
  attachments: Readonly<Record<string, string>>,
): WeaponSpec {
  const { placed } = resolveBuild(tree, attachments, parts);
  return weaponSpec(
    adaptWeapon(weapon),
    placed.map((p: PlacedPart<AttachablePart>) => adaptMod(p.part)),
  );
}

export interface FittedPart {
  readonly path: string;
  readonly itemId: string;
}

/** Everything a swap takes off besides the part it replaces, in the order it came off. */
export function lostWith(swap: SwapPlanned, path: string): FittedPart[] {
  return swap.cameOff.flatMap(partsOf).filter((p) => p.path !== path);
}

/** A set-aside part and everything on it, one entry per part. */
export function partsOf(aside: AsidePart): FittedPart[] {
  return [
    { path: aside.path, itemId: aside.itemId },
    ...Object.entries(aside.under).map(([rel, itemId]) => ({
      path: `${aside.path}/${rel}`,
      itemId,
    })),
  ];
}

export interface SwapOption {
  readonly itemId: string;
  readonly part: AttachablePart;
  readonly fitted: boolean;
  readonly availability: ItemAvailability;
  /** What fitting it does, or `null` when it clashes with a part its slot sits on. */
  readonly effect: {
    /** Change in the whole build's ergonomics, as shown (floored at 0). */
    readonly ergonomics: number;
    readonly recoil: number;
    /** What comes off besides the part it replaces. */
    readonly lost: readonly FittedPart[];
  } | null;
  /** The part it clashes with when it cannot be fitted at all. */
  readonly blockedBy: string | null;
  /** A mount in a sight slot: it does nothing without a sight on it. */
  readonly mount: boolean;
  /** Such a mount that no sight would move across to. */
  readonly needsSight: boolean;
}

const SIGHT = "ItemPropertiesScope";

/** Everything that fits `slot`, with what fitting it does to the whole build. */
export function swapOptions(
  bench: BenchParts,
  attachments: Readonly<Record<string, string>>,
  slot: SlotNode,
  availabilityOf: (itemId: string) => ItemAvailability,
): SwapOption[] {
  const now = specOf(bench, attachments);
  const inSightSlot = takesSight(slot.path);
  return slot.allowedItems.flatMap(({ id }): SwapOption[] => {
    const part = bench.parts.get(id);
    if (part === undefined) return [];
    const mount =
      inSightSlot &&
      isModLikePart(part) &&
      part.properties.propertiesType !== SIGHT &&
      (bench.tree.graph.owners[id]?.slots.length ?? 0) > 0;
    const base = { itemId: id, part, availability: availabilityOf(id), mount };
    const plan = planSwap(attachments, { path: slot.path, itemId: id }, bench);
    if (!plan.ok) {
      const blockedBy = plan.clashes[0]!.withItemId;
      return [{ ...base, fitted: false, effect: null, blockedBy, needsSight: false }];
    }
    const next = specOf(bench, plan.attachments);
    const hasSight = Object.entries(plan.attachments).some(
      ([path, itemId]) =>
        path.startsWith(`${slot.path}/`) &&
        bench.parts.get(itemId)?.properties.propertiesType === SIGHT,
    );
    return [
      {
        ...base,
        fitted: attachments[slot.path] === id,
        effect: {
          ergonomics: shownErgonomics(next.ergonomics) - shownErgonomics(now.ergonomics),
          recoil: next.verticalRecoil - now.verticalRecoil,
          lost: lostWith(plan, slot.path),
        },
        blockedBy: null,
        needsSight: mount && !hasSight,
      },
    ];
  });
}

export const SWAP_SORTS = ["recoil", "ergonomics", "price", "keeps"] as const;
export type SwapSort = (typeof SWAP_SORTS)[number];

function sortKey(option: SwapOption, sort: SwapSort): readonly [number, number] {
  const { ergonomics, recoil, lost } = option.effect ?? { ergonomics: 0, recoil: 0, lost: [] };
  const price = option.availability.available ? option.availability.priceRUB : null;
  switch (sort) {
    case "recoil":
      return [recoil, -ergonomics];
    case "ergonomics":
      return [-ergonomics, recoil];
    case "price":
      return [price ?? Number.MAX_VALUE, -ergonomics];
    case "keeps":
      // Then the best all-round part: 4 ergonomics weigh as much as 1 recoil.
      return [lost.length, recoil - ergonomics / 4];
  }
}

export interface SwapFilter {
  readonly search: string;
  readonly sort: SwapSort;
  /** Only parts the player can buy now. The fitted part always stays. */
  readonly buyable: boolean;
}

/**
 * The list as shown: the fitted part first, then what can be bought before what cannot, then the
 * sort. Mounts come after every sight, and parts that cannot be fitted come last.
 */
export function arrangeOptions(
  options: readonly SwapOption[],
  { search, sort, buyable }: SwapFilter,
): SwapOption[] {
  const needle = search.trim().toLowerCase();
  const rank = (o: SwapOption) =>
    o.fitted
      ? 0
      : 1 + Number(o.effect === null) * 4 + Number(o.mount) * 2 + Number(!o.availability.available);
  return options
    .filter(
      (o) =>
        o.fitted ||
        ((!buyable || o.availability.available) &&
          `${o.part.shortName} ${o.part.name}`.toLowerCase().includes(needle)),
    )
    .map((option) => ({ option, rank: rank(option), key: sortKey(option, sort) }))
    .sort((a, b) => a.rank - b.rank || a.key[0] - b.key[0] || a.key[1] - b.key[1])
    .map(({ option }) => option);
}

/** "83 fit, 48 of them mounts, listed last. You can buy 77. 1 swap keeps everything else on." */
export function describeOptions(options: readonly SwapOption[]): string {
  const total = options.length;
  const mounts = options.filter((o) => o.mount).length;
  const buyable = options.filter((o) => o.availability.available).length;
  const swaps = options.filter((o) => !o.fitted && o.effect !== null);
  const clean = swaps.filter((o) => o.effect?.lost.length === 0).length;
  const fit =
    mounts > 0 && mounts < total
      ? `${total} fit, ${mounts} of them mounts, listed last.`
      : `${total} fit.`;
  const keeps =
    swaps.length === 0
      ? ""
      : clean === swaps.length
        ? " No swap takes anything else off."
        : clean === 0
          ? " Every swap takes something else off."
          : ` ${clean} ${clean === 1 ? "swap keeps" : "swaps keep"} everything else on.`;
  return `${fit} You can buy ${buyable === total ? "all of them" : buyable}.${keeps}`;
}
