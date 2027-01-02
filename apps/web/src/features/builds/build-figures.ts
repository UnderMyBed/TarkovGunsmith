import { useMemo } from "react";
import {
  itemAvailability,
  partsById,
  presetAvailability,
  resolveBuild,
  snapshotWeaponTree,
  useBuilderSnapshot,
  useLivePrices,
  usePartCatalog,
  useWeaponList,
  useWeaponPresets,
  type AttachablePart,
  type BuilderSnapshot,
  type PriceGate,
  type PricedPreset,
  type WeaponListItem,
} from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { priceBench, type BenchPrice } from "../builder/bench/bench-price.js";
import { closestPicture, type BuildPicture } from "../builder/bench/picture.js";
import { specOf, type BenchParts } from "../builder/bench/swap-options.js";
import { benchWarnings } from "../builder/bench/warnings.js";
import { needsLine } from "../builder/bench/where-to-buy.js";
import { formatRub, pricesStatus, type PricesStatus } from "../builder/build-price.js";
import { shownErgonomics } from "../builder/ergonomics.js";
import { oneDecimal } from "../builder/figures.js";
import type { QuestName } from "../builder/quest-names.js";
import { track } from "../../observability/track.js";
import { createBuild, type SavedBuild } from "./saved-builds.js";

/** The game data the cards read, priced as far as prices are in. */
export interface GameData {
  readonly snapshot: BuilderSnapshot;
  readonly weapons: ReadonlyMap<string, WeaponListItem>;
  readonly parts: ReadonlyMap<string, AttachablePart>;
  readonly presets: Readonly<Record<string, readonly PricedPreset[]>>;
  readonly prices: PricesStatus;
}

export function useGameData(): {
  readonly game: GameData | null;
  readonly error: Error | null;
  readonly retry: () => void;
} {
  const snapshot = useBuilderSnapshot();
  const weapons = useWeaponList().data;
  const catalog = usePartCatalog().data;
  const presets = useWeaponPresets().data;
  const live = useLivePrices();
  const asOf = live.data?.asOf;
  const pricesError = live.error;
  const game = useMemo<GameData | null>(
    () =>
      snapshot.data && weapons && catalog && presets
        ? {
            snapshot: snapshot.data,
            weapons: new Map(weapons.map((w) => [w.id, w])),
            parts: partsById(catalog),
            presets,
            prices: pricesStatus({ data: asOf ? { asOf } : undefined, error: pricesError }),
          }
        : null,
    [snapshot.data, weapons, catalog, presets, asOf, pricesError],
  );
  return { game, error: snapshot.error, retry: () => void snapshot.refetch() };
}

/** What a build is called: its own name, or its gun's. */
export function buildName(
  game: Pick<GameData, "weapons">,
  { build }: Pick<SavedBuild, "build">,
): string {
  const name = "name" in build ? build.name : undefined;
  if (name) return name;
  const weapon = game.weapons.get(build.weaponId);
  return weapon === undefined ? "Unnamed build" : `${weapon.shortName} build`;
}

/** Starts a build of a gun as it is sold, and gives its id. `null` when it can't be stored. */
export function createStockBuild(game: GameData, weapon: WeaponListItem): string | null {
  const stock = game.presets[weapon.id]?.find((p) => p.isDefault);
  const id = createBuild({ weaponId: weapon.id, attachments: stock?.attachments ?? {} });
  if (id !== null) track("weapon_selected", { weaponId: weapon.id });
  return id;
}

/** What a card says about a build. */
export interface CardFigures {
  readonly picture: BuildPicture;
  /** "69.2 ergo, 68.8 recoil" */
  readonly stats: string;
  /** "₽548,038", or `null` while it isn't known. */
  readonly price: string | null;
}

/** Everything known about a build of `bench.weapon`. */
export interface BuildFigures extends CardFigures {
  readonly bench: BenchParts;
  readonly spec: WeaponSpec;
  readonly resolved: ReturnType<typeof resolveBuild<AttachablePart>>;
  /** `null` until prices are in. */
  readonly cost: BenchPrice | null;
}

export function buildFigures(
  game: GameData,
  gate: PriceGate,
  weapon: WeaponListItem,
  attachments: Readonly<Record<string, string>>,
): BuildFigures {
  const presets = game.presets[weapon.id] ?? [];
  const bench = { weapon, parts: game.parts, tree: snapshotWeaponTree(game.snapshot, weapon.id) };
  const resolved = resolveBuild(bench.tree, attachments, game.parts);
  const spec = specOf(bench, attachments);
  const cost =
    game.prices.state === "ready"
      ? priceBench(
          gate,
          weapon,
          resolved.placed.map((p) => p.part),
          presets,
        )
      : null;
  return {
    bench,
    spec,
    resolved,
    cost,
    picture: closestPicture(weapon, presets, resolved.attachments),
    stats: `${oneDecimal(shownErgonomics(spec.ergonomics))} ergo, ${oneDecimal(spec.verticalRecoil)} recoil`,
    price: cost === null ? null : priceText(cost),
  };
}

/** The price of what can be bought. "+" says it leaves something out: the card says what. */
function priceText({ price, leftOut }: BenchPrice): string | null {
  if (price.status === "unobtainable") return null;
  if (price.status === "unknown") return `${formatRub(price.knownRUB)}+`;
  return `${formatRub(price.totalRUB)}${leftOut.length === 0 ? "" : "+"}`;
}

/** One line on where a build stands: its first problem, or that there is none. */
export interface BuildStatus {
  readonly text: string;
  readonly problem: boolean;
}

/** A saved build's card. `attachments` and `orphaned` as `loadSavedBuild` reads them today. */
export function savedCard(
  game: GameData,
  gate: PriceGate,
  weapon: WeaponListItem,
  build: {
    readonly attachments: Readonly<Record<string, string>>;
    readonly orphaned: readonly string[];
  },
  questName: QuestName,
): CardFigures & { readonly status: BuildStatus } {
  const {
    bench,
    resolved,
    cost,
    spec: _,
    ...card
  } = buildFigures(game, gate, weapon, build.attachments);
  const presets = game.presets[weapon.id] ?? [];
  const nameOf = (id: string) =>
    id === weapon.id ? weapon.shortName : (game.parts.get(id)?.shortName ?? "a part");
  const problem = benchWarnings({
    weapon,
    tree: bench.tree,
    resolved,
    orphaned: build.orphaned,
    bench: cost,
    gate,
    availabilityOf: (id) => itemAvailability(game.parts.get(id) ?? weapon, gate),
    nameOf,
    partName: (id) => game.parts.get(id)?.shortName,
    questName,
  })[0];
  const parts = resolved.placed.length;
  const unpriced = cost?.price.status === "unknown" ? [...new Set(cost.price.unpriced)] : [];
  const stock = presets.find((p) => p.isDefault)?.attachments ?? {};
  return {
    ...card,
    status:
      problem !== undefined
        ? { text: problem.text, problem: true }
        : unpriced.length > 0
          ? {
              text: `No price for ${unpriced.length === 1 ? nameOf(unpriced[0]!) : `${unpriced.length} parts`}`,
              problem: true,
            }
          : sameParts(resolved.attachments, stock)
            ? { text: "Stock gun, not modded yet", problem: false }
            : { text: `${parts} ${parts === 1 ? "part" : "parts"}`, problem: false },
  };
}

function sameParts(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) {
  const paths = Object.keys(a);
  return paths.length === Object.keys(b).length && paths.every((path) => a[path] === b[path]);
}

/** A gun in the picker, as its default preset: what a new build of it starts from. */
export function gunCard(
  game: GameData,
  gate: PriceGate,
  weapon: WeaponListItem,
  questName: QuestName,
): CardFigures & { readonly needs: string | null } {
  const stock = game.presets[weapon.id]?.find((p) => p.isDefault);
  const { cost, picture, stats, price } = buildFigures(
    game,
    gate,
    weapon,
    stock?.attachments ?? {},
  );
  let needs: string | null = null;
  if (cost !== null && (price === null || cost.leftOut.length > 0)) {
    const a = stock ? presetAvailability(stock, gate) : itemAvailability(weapon, gate);
    needs = a.available ? null : needsLine(a, questName);
  }
  return { picture, stats, price, needs };
}
