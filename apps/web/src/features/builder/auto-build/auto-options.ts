import {
  itemAvailability,
  partsById,
  weaponPaths,
  type AttachablePart,
  type PricedPreset,
  type PriceGate,
  type usePartKinds,
  type WeaponListItem,
  type WeaponTree,
} from "@tarkov/data";

/** The ids of the parts of each kind a gun can be asked to have. */
export type PartKinds = NonNullable<ReturnType<typeof usePartKinds>>;

/**
 * `none` asks for nothing, `any` for a sight of any kind. `reddot` is under 2x, `mid` 2x to under
 * 6x, `far` 6x and up; none of those three counts iron sights.
 */
export type SightChoice = "none" | "any" | "irons" | "reddot" | "mid" | "far";

/** The least rounds a magazine can be asked to hold. 0 asks for a magazine of any size. */
export const MAGAZINE_STEPS = [0, 30, 40, 60] as const;

/** What the player asks of every build Auto build finds. */
export interface AutoOptions {
  readonly suppressor: boolean;
  readonly light: boolean;
  readonly foregrip: boolean;
  readonly sight: SightChoice;
  /** `null` asks for no magazine. */
  readonly magazine: (typeof MAGAZINE_STEPS)[number] | null;
  /** The most to spend, as typed. */
  readonly budgetText: string;
  /** Search only what the player can buy. Has no effect without a profile. */
  readonly onlyBuyable: boolean;
  /** Item ids every build has. */
  readonly keep: readonly string[];
  /** Item ids no build has. */
  readonly leaveOut: readonly string[];
}

/**
 * What can be asked for of this gun: a control with nothing behind it is not offered. `sights`
 * and `magazines` leave out "any" and 0, which alone are no choice, so an empty list is no control.
 */
export interface Offered {
  readonly suppressor: boolean;
  readonly light: boolean;
  readonly foregrip: boolean;
  readonly sights: readonly Sight[];
  readonly magazines: readonly (typeof MAGAZINE_STEPS)[number][];
  /** It takes a magazine of some size, so one can be asked for even with no sizes to offer. */
  readonly anyMagazine: boolean;
}

/** One must-have, as the solver and a refusal read it. */
export interface Ask {
  /** Reads on from "Don't ask for", or "Don't keep" for a part that is `kept`. */
  readonly label: string;
  /** One part the player asked to keep, rather than any of a kind. */
  readonly kept?: true;
  /** Every part that meets it. */
  readonly ids: ReadonlySet<string>;
  /** The options asking for less: a given sight or size becomes any, and any becomes none. */
  readonly clear: (options: AutoOptions) => AutoOptions;
}

type Sight = Exclude<SightChoice, "none" | "any">;
const SIGHTS: readonly Sight[] = ["irons", "reddot", "mid", "far"];
const SIGHT_LABELS: Readonly<Record<Sight, string>> = {
  irons: "iron sights",
  reddot: "a red dot",
  mid: "a 2–5× sight",
  far: "a 6× or stronger sight",
};

/**
 * The most parts that can be kept. The solver takes 31 must-haves, and the other options make up
 * to five.
 */
export const MAX_KEPT = 26;

/** Every part the gun can take, at any depth. */
export function reachableParts(
  { graph, weaponId }: WeaponTree,
  parts: ReadonlyMap<string, AttachablePart>,
): readonly AttachablePart[] {
  const found = new Map<string, AttachablePart>();
  const owners = [weaponId];
  // Grows while it is read: each part is added once, when first reached.
  for (const owner of owners) {
    for (const id of (graph.owners[owner]?.slots ?? []).flatMap((s) => s.allowedItemIds)) {
      const part = parts.get(id);
      if (part === undefined || found.has(id)) continue;
      found.set(id, part);
      owners.push(id);
    }
  }
  return [...found.values()];
}

function sightOf({ id, properties }: AttachablePart, kinds: PartKinds): Sight | null {
  if (kinds.ironSight.has(id)) return "irons";
  if (properties.propertiesType !== "ItemPropertiesScope") return null;
  if (properties.zoom < 2) return "reddot";
  return properties.zoom < 6 ? "mid" : "far";
}

function holds({ properties }: AttachablePart, rounds: number): boolean {
  return properties.propertiesType === "ItemPropertiesMagazine" && properties.capacity >= rounds;
}

/** Every optic the gun can take, and everything else a scope slot takes but iron sights. */
function opticsOf(
  reachable: readonly AttachablePart[],
  kinds: PartKinds,
  { graph, weaponId }: WeaponTree,
): ReadonlySet<string> {
  const scopeSlots = [weaponId, ...reachable.map((p) => p.id)]
    .flatMap((owner) => graph.owners[owner]?.slots ?? [])
    .filter((slot) => slot.nameId.startsWith("mod_scope"));
  const optics = reachable.filter((p) => sightOf(p, kinds) !== null).map((p) => p.id);
  return new Set(
    [...scopeSlots.flatMap((s) => s.allowedItemIds), ...optics].filter(
      (id) => !kinds.ironSight.has(id),
    ),
  );
}

export function offeredFor(
  reachable: readonly AttachablePart[],
  kinds: PartKinds,
  tree: WeaponTree,
): Offered {
  const any = (ids: ReadonlySet<string>) => reachable.some((p) => ids.has(p.id));
  const optics = opticsOf(reachable, kinds, tree);
  // Some iron sights only sit on an optic, which a gun on iron sights does not have.
  const withoutOptics = reachableParts(tree, partsById(reachable.filter((p) => !optics.has(p.id))));
  return {
    suppressor: any(kinds.suppressor),
    light: any(kinds.light),
    foregrip: any(kinds.foregrip),
    sights: SIGHTS.filter((sight) =>
      (sight === "irons" ? withoutOptics : reachable).some((p) => sightOf(p, kinds) === sight),
    ),
    magazines: MAGAZINE_STEPS.filter((n) => n > 0 && reachable.some((p) => holds(p, n))),
    anyMagazine: reachable.some((p) => holds(p, 0)),
  };
}

/**
 * Starts from what the build has, as far as the player can get it: a kind of part is asked for
 * only when they can get one of it and what holds it, alone or with the gun. With more than one
 * sight on it, the strongest counts. With no sight or magazine on it that they can get, any will do,
 * and none is asked for when they can get none at all.
 */
export function optionsFrom(
  build: Readonly<Record<string, string>>,
  reachable: readonly AttachablePart[],
  kinds: PartKinds,
  gate: PriceGate,
  {
    weapon,
    tree,
    presets,
  }: {
    readonly weapon: WeaponListItem;
    readonly tree: WeaponTree;
    readonly presets: readonly PricedPreset[];
  },
): AutoOptions {
  const fitted = new Set(Object.values(build));
  const withGun = new Set(
    weaponPaths(gate, weapon, presets).flatMap((path) => [...path.covers.keys()]),
  );
  const gettable = reachable.filter(
    (p) => withGun.has(p.id) || itemAvailability(p, gate).available,
  );
  const has = offeredFor(
    reachable.filter((p) => fitted.has(p.id)),
    kinds,
    tree,
  );
  const inReach = reachableParts(tree, partsById(gettable));
  const canGet = offeredFor(inReach, kinds, tree);
  return {
    suppressor: has.suppressor && canGet.suppressor,
    light: has.light && canGet.light,
    foregrip: has.foregrip && canGet.foregrip,
    sight:
      has.sights.filter((s) => canGet.sights.includes(s)).at(-1) ??
      (inReach.some((p) => sightOf(p, kinds) !== null) ? "any" : "none"),
    magazine:
      has.magazines.filter((n) => canGet.magazines.includes(n)).at(-1) ??
      (inReach.some((p) => holds(p, 0)) ? 0 : null),
    budgetText: "",
    onlyBuyable: true,
    keep: [],
    leaveOut: [],
  };
}

/** The must-haves in the order the solver is given them, so a refusal's index names its option. */
export function asksOf(
  options: AutoOptions,
  reachable: readonly AttachablePart[],
  kinds: PartKinds,
): readonly Ask[] {
  const idsWhere = (is: (part: AttachablePart) => boolean) =>
    new Set(reachable.filter(is).map((p) => p.id));
  const asks: Ask[] = [];
  const ask = (
    label: string,
    is: (part: AttachablePart) => boolean,
    without: Partial<AutoOptions>,
  ) => asks.push({ label, ids: idsWhere(is), clear: (o) => ({ ...o, ...without }) });
  const { sight, magazine } = options;
  if (options.suppressor)
    ask("a suppressor", (p) => kinds.suppressor.has(p.id), { suppressor: false });
  if (options.light) ask("a light or laser", (p) => kinds.light.has(p.id), { light: false });
  if (options.foregrip) ask("a foregrip", (p) => kinds.foregrip.has(p.id), { foregrip: false });
  if (sight === "any") {
    const isSight = (p: AttachablePart) => sightOf(p, kinds) !== null;
    if (reachable.some(isSight)) ask("a sight", isSight, { sight: "none" });
  } else if (sight !== "none") {
    ask(SIGHT_LABELS[sight], (p) => sightOf(p, kinds) === sight, { sight: "any" });
  }
  if (magazine === 0) {
    const isMagazine = (p: AttachablePart) => holds(p, 0);
    if (reachable.some(isMagazine)) ask("a magazine", isMagazine, { magazine: null });
  } else if (magazine !== null) {
    ask(`a magazine of ${magazine} rounds or more`, (p) => holds(p, magazine), { magazine: 0 });
  }
  for (const id of options.keep.slice(0, MAX_KEPT)) {
    asks.push({
      kept: true,
      label: `the ${reachable.find((p) => p.id === id)?.shortName ?? id}`,
      ids: new Set([id]),
      clear: (o) => ({ ...o, keep: o.keep.filter((kept) => kept !== id) }),
    });
  }
  return asks;
}

/** What no build may have: the parts left out and, with iron sights asked for, every optic. */
export function excludedBy(
  options: AutoOptions,
  reachable: readonly AttachablePart[],
  kinds: PartKinds,
  tree: WeaponTree,
): ReadonlySet<string> {
  const optics = options.sight === "irons" ? opticsOf(reachable, kinds, tree) : [];
  return new Set([...options.leaveOut, ...optics]);
}
