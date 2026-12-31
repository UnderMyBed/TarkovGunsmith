import {
  itemAvailability,
  visibleSlots,
  type AttachablePart,
  type BuildV6,
  type PriceGate,
  type SlotNode,
} from "@tarkov/data";
import { weaponSpec } from "@tarkov/ballistics";
import { adaptMod, adaptWeapon } from "../../data-adapters/adapters.js";
import { buildFigures, type BuildFigures, type GameData } from "../../builds/build-figures.js";
import { AREAS, areaOf, listNames, slotTitles } from "../bench/areas.js";
import { change } from "../bench/bench-stats.js";
import { benchWarnings, lacksBarrel } from "../bench/warnings.js";
import { needsLine } from "../bench/where-to-buy.js";
import { formatRub } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import { formatDelta, oneDecimal, type Direction } from "../figures.js";
import type { QuestName } from "../quest-names.js";

/** A build on one side, with everything the page says about it. */
export interface Compared {
  readonly name: string;
  /** The player's own build it is, or `null` for any other. */
  readonly savedId: string | null;
  readonly build: BuildV6;
  /** `null` when its gun is no longer in the game. */
  readonly figures: BuildFigures | null;
}

export function compared(
  game: GameData,
  gate: PriceGate,
  build: BuildV6,
  savedId: string | null,
): Compared {
  const weapon = game.weapons.get(build.weaponId);
  return {
    savedId,
    build,
    name: build.name || (weapon ? `${weapon.shortName} build` : "Unnamed build"),
    figures: weapon ? buildFigures(game, gate, weapon, build.attachments) : null,
  };
}

/** What is wrong with a build, other than its price, which the stats cover. */
export function problemsOf(
  game: GameData,
  gate: PriceGate,
  { build }: Compared,
  { bench, resolved }: BuildFigures,
  questName: QuestName,
): string[] {
  return benchWarnings({
    weapon: bench.weapon,
    tree: bench.tree,
    resolved,
    orphaned: build.orphaned,
    bench: null,
    gate: null,
    availabilityOf: (id) => itemAvailability(game.parts.get(id) ?? bench.weapon, gate),
    nameOf: (id) => game.parts.get(id)?.shortName ?? "a part",
    partName: (id) => game.parts.get(id)?.shortName,
    questName,
  }).map((w) => w.text);
}

/** One stat of both builds, and how the right one compares. */
export interface StatLine {
  readonly label: string;
  readonly left: string;
  readonly right: string;
  /** "4.5 better", "Same", or blank when they can't be compared. */
  readonly note: string;
  readonly direction: Direction;
}

const two = (value: number) => value.toFixed(2);
const SAME = { note: "Same", direction: null } as const;

export function statLines(game: GameData, left: BuildFigures, right: BuildFigures): StatLine[] {
  const line = (
    label: string,
    of: (figures: BuildFigures) => number,
    lowerIsBetter: boolean,
    format: (value: number) => string,
  ): StatLine => {
    const was = of(left);
    const now = of(right);
    return {
      label,
      left: format(was),
      right: format(now),
      ...(change(now, was, lowerIsBetter, format) ?? SAME),
    };
  };
  const barrel = [left, right].map(
    ({ bench, resolved }) =>
      !lacksBarrel(bench.tree, resolved.attachments, game.presets[bench.weapon.id] ?? []),
  );
  const accuracy = line("Accuracy, MOA", (f) => f.spec.accuracy, true, two);
  const range = right.spec.sightingRange - left.spec.sightingRange;
  return [
    line("Ergonomics", (f) => shownErgonomics(f.spec.ergonomics), false, oneDecimal),
    line("Vertical recoil", (f) => f.spec.verticalRecoil, true, oneDecimal),
    line("Horizontal recoil", (f) => f.spec.horizontalRecoil, true, oneDecimal),
    barrel[0] && barrel[1]
      ? accuracy
      : {
          label: accuracy.label,
          left: barrel[0] ? accuracy.left : "None",
          right: barrel[1] ? accuracy.right : "None",
          note: barrel[0] || barrel[1] ? "One has no barrel" : "Neither has a barrel",
          direction: null,
        },
    line("Weight, kg", (f) => f.spec.weight, true, two),
    {
      label: "Sight range, m",
      left: String(left.spec.sightingRange),
      right: String(right.spec.sightingRange),
      note: range === 0 ? "Same" : `${Math.abs(range)} ${range > 0 ? "more" : "less"}`,
      direction: null,
    },
    {
      label: "Price",
      left: left.price ?? "—",
      right: right.price ?? "—",
      ...priceNote(left, right),
    },
  ];
}

/** What a build's price does not hold: parts that can't be bought, and parts nobody prices. */
function outOf({ cost }: BuildFigures): readonly string[] {
  if (cost === null || cost.price.status === "unobtainable") return [];
  const unpriced = cost.price.status === "unknown" ? cost.price.unpriced : [];
  return [...new Set([...cost.leftOut, ...unpriced])].sort();
}

/** Two prices compare only when both are known and leave the same things out. */
function priceNote(left: BuildFigures, right: BuildFigures): Pick<StatLine, "note" | "direction"> {
  const was = left.cost?.price;
  const now = right.cost?.price;
  if (was?.status !== "priced" || now?.status !== "priced") return { note: "", direction: null };
  if (outOf(left).join() !== outOf(right).join())
    return { note: "Not like for like", direction: null };
  const more = now.totalRUB - was.totalRUB;
  if (Math.round(more) === 0) return SAME;
  return {
    note: `${formatRub(Math.abs(more))} ${more > 0 ? "more" : "less"}`,
    direction: more > 0 ? "worse" : "better",
  };
}

/** What the prices leave out, as sentences. */
export function priceNotes(
  game: GameData,
  gate: PriceGate,
  sides: readonly [Compared & { figures: BuildFigures }, Compared & { figures: BuildFigures }],
  questName: QuestName,
): string[] {
  const describe = (ids: readonly string[]) => {
    const names = ids.map((id) => {
      const item = game.parts.get(id) ?? game.weapons.get(id);
      if (item === undefined) return "a part";
      const a = itemAvailability(item, gate);
      if (a.available) return `${item.shortName} (no price known)`;
      const needs = needsLine(a, questName);
      return `${item.shortName} (${needs.charAt(0).toLowerCase()}${needs.slice(1)})`;
    });
    return listNames(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);
  };
  const [left, right] = sides;
  const notes = sides.flatMap(({ name, figures }) =>
    figures.cost?.price.status === "unobtainable"
      ? [`${name} has no price: the ${figures.bench.weapon.shortName} can't be bought yet.`]
      : [],
  );
  const outs = [outOf(left.figures), outOf(right.figures)] as const;
  if (outs[0].length > 0 && outs[0].join() === outs[1].join()) {
    return [...notes, `Neither price includes ${describe(outs[0])}.`];
  }
  return [
    ...notes,
    ...sides.flatMap(({ name }, i) =>
      outs[i]!.length === 0 ? [] : [`The price of ${name} leaves out ${describe(outs[i]!)}.`],
    ),
  ];
}

/** A slot the two builds fill differently. */
export interface PartDifference {
  readonly path: string;
  readonly slot: string;
  readonly left: Fitting;
  readonly right: Fitting;
}

/** What one build has in a slot. `"no-slot"`: nothing on it has that slot. */
export type Fitting = { readonly itemId: string } | "empty" | "no-slot";

export interface PartDifferences {
  readonly differ: readonly PartDifference[];
  /** How many parts are the same on both. */
  readonly same: number;
}

/** The slots the builds fill differently, area by area. */
export function partDifferences(left: BuildFigures, right: BuildFigures): PartDifferences {
  const slotsOf = ({ bench, resolved }: BuildFigures) =>
    visibleSlots(bench.tree, resolved.attachments);
  const sides = [left, right].map((figures) => {
    const slots = slotsOf(figures);
    return {
      slots,
      paths: new Set(slots.map((s) => s.path)),
      fitted: figures.resolved.attachments,
    };
  });
  const [a, b] = sides as [(typeof sides)[number], (typeof sides)[number]];
  const titles = new Map([...slotTitles(b.slots), ...slotTitles(a.slots)]);
  const all: readonly SlotNode[] = [...a.slots, ...b.slots.filter((s) => !a.paths.has(s.path))];
  const fitting = (side: (typeof sides)[number], path: string): Fitting => {
    const itemId = side.fitted[path];
    if (itemId !== undefined) return { itemId };
    return side.paths.has(path) ? "empty" : "no-slot";
  };
  const differ = all
    .filter(({ path }) => a.fitted[path] !== b.fitted[path])
    .map(({ path }) => ({
      path,
      slot: titles.get(path)!,
      left: fitting(a, path),
      right: fitting(b, path),
    }))
    .sort((x, y) => AREAS.indexOf(areaOf(x.path)) - AREAS.indexOf(areaOf(y.path)));
  const same = all.filter(
    ({ path }) => a.fitted[path] !== undefined && a.fitted[path] === b.fitted[path],
  ).length;
  return { differ, same };
}

/** What a part does on its gun: "+5 ergo, −1.8 recoil", or "No change" for one that does neither. */
export function partEffect({ bench: { weapon } }: BuildFigures, part: AttachablePart): string {
  const gun = adaptWeapon(weapon);
  const bare = weaponSpec(gun, []);
  const fitted = weaponSpec(gun, [adaptMod(part)]);
  const effects = [
    ["ergo", fitted.ergonomics - bare.ergonomics],
    ["recoil", fitted.verticalRecoil - bare.verticalRecoil],
  ] as const;
  const shown = effects.flatMap(([unit, value]) => {
    const text = formatDelta(value, 1, true);
    return text === "" ? [] : [`${text} ${unit}`];
  });
  return shown.join(", ") || "No ergo or recoil";
}
