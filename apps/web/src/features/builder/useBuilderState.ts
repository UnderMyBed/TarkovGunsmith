import { useMemo, useState } from "react";
import {
  useBuilderSnapshot,
  useLivePrices,
  usePartCatalog,
  useWeaponList,
  useWeaponPresets,
  useWeaponTree,
  applyWorkbenchAction,
  canUndo,
  itemAvailability,
  partsById,
  record,
  resolveBuild,
  startHistory,
  toBuildPayload,
  toWorkbench,
  undo,
  type AttachablePart,
  type BuildContext,
  type AsidePart,
  type History,
  type BuildV6,
  type ResolvedBuild,
  type PriceGate,
  type PricedPreset,
  type WeaponListItem,
  type Workbench,
  type WorkbenchAction,
} from "@tarkov/data";
import type { MountedMagazine } from "@tarkov/data";
import { weaponSpec, type WeaponSpec } from "@tarkov/ballistics";
import { adaptMod, adaptWeapon, mountedMagazine } from "../data-adapters/adapters.js";
import { priceBench, type BenchPrice } from "./bench/bench-price.js";
import { specOf, type BenchParts } from "./bench/swap-options.js";
import { pricesStatus, type PricesStatus } from "./build-price.js";
import type { Bought } from "./buy/buy-plan.js";

const EMPTY_PARTS: AttachablePart[] = [];
const NO_PRESETS: PricedPreset[] = [];

/** A build as the page opens it. */
export interface OpenedBuild {
  /** Already through `loadSavedBuild`: current version, whatever has no slot in `orphaned`. */
  readonly build: BuildV6;
  readonly locked: readonly string[];
  readonly aside: readonly AsidePart[];
  /** What is ticked off its Buy list. */
  readonly bought: Bought | null;
}

export interface UseBuilderStateArgs {
  initial: OpenedBuild;
  /** Whose gates apply: a profile, or `null` to count everything as unlocked. */
  gate: PriceGate;
  /** Save metadata — folded into `currentBuild` alongside the weapon/mod state below. */
  buildName: string;
  buildDescription: string;
  embedProfileOnSave: boolean;
}

export interface UseBuilderStateResult {
  isLoading: boolean;
  error: Error | null;

  weaponId: string;
  /**
   * Whose gates apply. What every part needs, the presets, the price and the optimizer all read
   * this one value.
   */
  gate: PriceGate;
  selectedWeapon: WeaponListItem | undefined;
  /** The selected weapon's presets, priced, default first. */
  weaponPresets: readonly PricedPreset[];

  tree: ReturnType<typeof useWeaponTree>;
  /** Every slot-attachable part: mods, barrels, scopes, magazines, cylinder ammo. */
  parts: AttachablePart[];

  attachments: Record<string, string>;
  /** The build resolved against its slot tree; `null` until the tree and parts load. */
  resolved: ResolvedBuild<AttachablePart> | null;
  /** How many parts are on the weapon: one per filled slot. */
  attachedCount: number;
  orphaned: string[];
  /** Paths whose part Auto build leaves alone. */
  locked: readonly string[];
  /** Parts that came off and can go back on, newest first. */
  aside: readonly AsidePart[];
  /**
   * Every change to the build goes through here, and each is one step of undo. Throws for a
   * change the build refuses (`planSwap`, `planRefit`).
   */
  dispatch: (action: WorkbenchAction) => void;
  /** Takes back the last change; `null` when there is none. */
  undo: (() => void) | null;
  /** How many changes undo can still take back. */
  undoSteps: number;
  applyPreset: (next: Readonly<Record<string, string>>) => void;
  /** What is ticked off the Buy list. Not a step of undo, which is for the build. */
  bought: Bought | null;
  setBought: (bought: Bought | null) => void;
  /** Every part's availability under {@link gate}. */
  availabilityById: Map<string, ReturnType<typeof itemAvailability>>;

  spec: WeaponSpec | null;
  /** The magazine in the weapon's magazine slot, or `null` with none fitted. */
  magazine: MountedMagazine | null;
  /** The weapon's default preset: what the build page measures against. `null` without one. */
  defaultSpec: WeaponSpec | null;
  /** The build as the swap list reads it; `null` until the weapon, tree and parts load. */
  bench: BenchParts | null;
  currentBuild: BuildV6;
  /** What the parts the player can buy cost, and which it leaves out. */
  benchPrice: BenchPrice | null;
  prices: PricesStatus;

  /** The build's gun is no longer in the game data. */
  weaponGone: boolean;
  /** When the game data was last updated upstream (ISO 8601), once the snapshot has loaded. */
  dataAsOf: string | null;
}

/**
 * The core "what is this build" state: its parts, locks, tray and undo, and everything derived
 * from them (availability, stats, price, what no longer exists). The gate and the save metadata
 * come in as inputs, since the page's other hooks read them too.
 */
export function useBuilderState({
  initial,
  gate,
  buildName,
  buildDescription,
  embedProfileOnSave,
}: UseBuilderStateArgs): UseBuilderStateResult {
  const snapshot = useBuilderSnapshot();
  const weapons = useWeaponList();
  const catalog = usePartCatalog();
  const presets = useWeaponPresets();
  const livePrices = useLivePrices();

  const [history, setHistory] = useState<History<Workbench>>(() =>
    startHistory({
      ...toWorkbench({
        weaponId: initial.build.weaponId,
        attachments: { ...initial.build.attachments },
        orphaned: [...initial.build.orphaned],
      }),
      locked: initial.locked,
      aside: initial.aside,
    }),
  );
  const build = history.present;
  const [ticks, setBought] = useState(initial.bought);
  const { weaponId, attachments, orphaned } = build;
  const prices = pricesStatus(livePrices);

  const tree = useWeaponTree(weaponId);
  const byId = useMemo(() => partsById(catalog.data ?? []), [catalog.data]);
  const treeData = tree.data;
  const ctx = useMemo<BuildContext | null>(
    () => (treeData && catalog.data ? { tree: treeData, parts: byId } : null),
    [treeData, catalog.data, byId],
  );
  // The reducer throws on an action it refuses (no tree yet, a slot that does not take the
  // part). Applying it here, in the caller's event handler, keeps that throw out of a state
  // updater, where React would raise it during render.
  const dispatch = (action: WorkbenchAction) => {
    setHistory(record(history, applyWorkbenchAction(build, action, ctx)));
  };

  const selectedWeapon = useMemo(
    () => weapons.data?.find((w) => w.id === weaponId),
    [weapons.data, weaponId],
  );

  // Only parts on the weapon count, one entry per slot: a part fitted twice counts twice, for
  // stats and price alike. Until the tree and parts load nothing is known to be on it.
  const resolved = useMemo(
    () => (ctx ? resolveBuild(ctx.tree, attachments, byId) : null),
    [ctx, attachments, byId],
  );
  const placed = resolved?.placed;

  const availabilityById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof itemAvailability>>();
    for (const m of catalog.data ?? []) {
      map.set(m.id, itemAvailability(m, gate));
    }
    return map;
  }, [catalog.data, gate]);

  const spec = useMemo(() => {
    if (!selectedWeapon) return null;
    return weaponSpec(
      adaptWeapon(selectedWeapon),
      (placed ?? []).map((e) => adaptMod(e.part)),
    );
  }, [selectedWeapon, placed]);

  const magazine = useMemo(() => mountedMagazine(placed ?? []), [placed]);

  // Parts that have gone are not counted here: `loadSavedBuild` moved them to `orphaned`, and the
  // warning bar names them.
  const weaponGone = weapons.data !== undefined && selectedWeapon === undefined;

  const currentBuild = useMemo<BuildV6>(
    () =>
      toBuildPayload(build, {
        name: buildName,
        description: buildDescription,
        // A build made with everything unlocked was not made under a profile, so it carries none.
        ...(embedProfileOnSave && gate !== null ? { profile: gate } : {}),
      }),
    [build, buildName, buildDescription, embedProfileOnSave, gate],
  );

  const weaponPresets = presets.data?.[weaponId] ?? NO_PRESETS;
  const bench = useMemo<BenchParts | null>(
    () =>
      selectedWeapon && treeData && catalog.data
        ? { weapon: selectedWeapon, tree: treeData, parts: byId }
        : null,
    [selectedWeapon, treeData, catalog.data, byId],
  );
  const defaultSpec = useMemo(() => {
    const preset = weaponPresets.find((p) => p.isDefault);
    return bench && preset ? specOf(bench, preset.attachments) : null;
  }, [bench, weaponPresets]);
  const benchPrice = useMemo(
    () =>
      selectedWeapon && placed
        ? priceBench(
            gate,
            selectedWeapon,
            placed.map((p) => p.part),
            weaponPresets,
          )
        : null,
    [gate, selectedWeapon, placed, weaponPresets],
  );

  const replaceAll = (next: Readonly<Record<string, string>>) =>
    dispatch({ type: "replaceAll", attachments: next });
  const undoLast = canUndo(history) ? () => setHistory(undo(history)) : null;

  return {
    isLoading: snapshot.isLoading || weapons.isLoading || catalog.isLoading || presets.isLoading,
    error: snapshot.error ?? weapons.error ?? catalog.error ?? presets.error,

    weaponId,
    gate,
    selectedWeapon,
    weaponPresets,

    tree,
    parts: catalog.data ?? EMPTY_PARTS,

    attachments,
    resolved,
    attachedCount: placed?.length ?? 0,
    orphaned,
    locked: build.locked,
    aside: build.aside,
    dispatch,
    undo: undoLast,
    undoSteps: history.past.length,
    applyPreset: replaceAll,
    bought: ticks?.weaponId === weaponId ? ticks : null,
    setBought,
    availabilityById,

    spec,
    magazine,
    defaultSpec,
    bench,
    currentBuild,
    benchPrice,
    prices,

    weaponGone,
    dataAsOf: snapshot.data?.dataAsOf ?? null,
  };
}
