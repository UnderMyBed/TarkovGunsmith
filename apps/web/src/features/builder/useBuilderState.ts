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
  priceGate,
  record,
  resolveBuild,
  seedAttachments,
  startHistory,
  toBuildPayload,
  toWorkbench,
  undo,
  type AttachablePart,
  type BuildContext,
  type BuilderMode,
  type AsidePart,
  type BuildPrice,
  type History,
  type BuildV6,
  type ResolvedBuild,
  type PlayerProfile,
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
import { priceBuild, pricesStatus, type PricesStatus } from "./build-price.js";
import { usePendingSeed } from "./usePendingSeed.js";
import { track } from "../../observability/track.js";

/**
 * A weapon the picker lists. `lockedBy` is set only on the current weapon when the profile
 * cannot obtain it in progression mode: it stays listed so the picker still names what is on
 * screen.
 */
export type WeaponOption = WeaponListItem & {
  readonly lockedBy: Extract<ReturnType<typeof itemAvailability>, { available: false }> | null;
};

const EMPTY_PARTS: AttachablePart[] = [];
const NO_PRESETS: PricedPreset[] = [];

export interface UseBuilderStateArgs {
  /**
   * A saved build to start from, already through `loadSavedBuild`: current version, every
   * attachment on the weapon, the rest in `orphaned`. `undefined` for a new build.
   */
  initialBuild: BuildV6 | undefined;
  /** The player's profile: what gates everything in progression mode. */
  profile: PlayerProfile;
  /**
   * Theorycraft opens every gate; progression gates weapons, parts, presets and prices by
   * {@link profile}. Every one of them reads the one gate this makes.
   */
  mode: BuilderMode;
  /** Save metadata — folded into `currentBuild` alongside the weapon/mod state below. */
  buildName: string;
  buildDescription: string;
  embedProfileOnSave: boolean;
}

export interface UseBuilderStateResult {
  isLoading: boolean;
  error: Error | null;

  weaponOptions: WeaponOption[];
  weaponId: string;
  handleWeaponChange: (weaponId: string) => void;
  /**
   * Whose gates apply: the profile in progression, `null` in theorycraft. The weapon list,
   * the part pills, the preset picker, the price and the optimizer all read this one value.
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
  acceptOptimized: (attachments: Readonly<Record<string, string>>) => void;
  /**
   * The build as it stands is committed, by a share or a Compare handoff: a seed waiting for
   * live prices is dropped, as an edit drops it, so the build on screen stays the one handed
   * on.
   */
  commit: () => void;
  modNamesById: Record<string, string>;
  /** Every part's availability under {@link gate}. */
  availabilityById: Map<string, ReturnType<typeof itemAvailability>>;

  spec: WeaponSpec | null;
  /** The magazine in the weapon's magazine slot, or `null` with none fitted. */
  magazine: MountedMagazine | null;
  /** The weapon with nothing on it: what the optimizer measures against. */
  stockSpec: WeaponSpec | null;
  /** The weapon's default preset: what the build page measures against. `null` without one. */
  defaultSpec: WeaponSpec | null;
  /** The build as the swap list reads it; `null` until the weapon, tree and parts load. */
  bench: BenchParts | null;
  currentBuild: BuildV6;
  /** What the build costs under {@link gate}; `null` until the weapon and its parts load. */
  buildPrice: BuildPrice | null;
  /** What the parts the player can buy cost, and which it leaves out. */
  benchPrice: BenchPrice | null;
  prices: PricesStatus;

  /** Set when a loaded build's weapon is no longer in the game data. */
  upstreamDriftInfo: { missingWeapon: true } | null;
  /** When the game data was last updated upstream (ISO 8601), once the snapshot has loaded. */
  dataAsOf: string | null;
}

/**
 * The core "what is this build" domain state: weapon selection, attachments, orphan
 * tracking, and everything derived from them (availability, specs, price, drift detection).
 * Takes the viewer's profile and save metadata as inputs rather than owning them, since both
 * are genuinely shared with sibling hooks (`useShareBuild`, `useCompareHandoff`) that build
 * their own independent payloads from the same pieces.
 */
export function useBuilderState({
  initialBuild,
  profile,
  mode,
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
    startHistory(
      toWorkbench({
        weaponId: initialBuild?.weaponId ?? "",
        attachments: { ...initialBuild?.attachments },
        orphaned: [...(initialBuild?.orphaned ?? [])],
      }),
    ),
  );
  const build = history.present;
  const { weaponId, attachments, orphaned } = build;
  const gate = priceGate(mode, profile);
  const prices = pricesStatus(livePrices);
  // A progression seed made before live prices arrived is redone once they do, unless the
  // build is edited or committed first.
  const pendingSeed = usePendingSeed({
    mode,
    prices,
    weaponId,
    reseed: (id) => {
      const seed = seedAttachments(presets.data?.[id] ?? [], mode, profile);
      const present = applyWorkbenchAction(
        build,
        { type: "changeWeapon", weaponId: id, seed },
        null,
      );
      // The same step, redone: undo still goes back to the weapon before it.
      setHistory({ ...history, present });
    },
  });

  const tree = useWeaponTree(weaponId);
  const byId = useMemo(() => partsById(catalog.data ?? []), [catalog.data]);
  const treeData = tree.data;
  const ctx = useMemo<BuildContext | null>(
    () => (treeData && catalog.data ? { tree: treeData, parts: byId } : null),
    [treeData, catalog.data, byId],
  );
  // The reducer throws on an action it refuses (no tree yet, a slot that does not take the
  // part). Applying it here, in the caller's event handler as each Compare side does, keeps
  // that throw out of a state updater, where React would raise it during render.
  const dispatch = (action: WorkbenchAction) => {
    const next = applyWorkbenchAction(build, action, ctx);
    // Picking the first weapon is where undo starts: before it there is no build to go back to.
    setHistory(build.weaponId === "" ? startHistory(next) : record(history, next));
    pendingSeed.clear();
  };

  const weaponAvailabilityById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof itemAvailability>>();
    for (const w of weapons.data ?? []) {
      map.set(w.id, itemAvailability(w, gate));
    }
    return map;
  }, [weapons.data, gate]);

  const weaponOptions = useMemo((): WeaponOption[] => {
    if (!weapons.data) return [];
    const sorted = [...weapons.data].sort((a, b) => a.name.localeCompare(b.name));
    if (gate === null) return sorted.map((w) => ({ ...w, lockedBy: null }));
    const out: WeaponOption[] = [];
    for (const w of sorted) {
      const availability = weaponAvailabilityById.get(w.id);
      if (availability?.available === true) out.push({ ...w, lockedBy: null });
      else if (w.id === weaponId && availability !== undefined) {
        out.push({ ...w, lockedBy: availability });
      }
    }
    return out;
  }, [weapons.data, weaponAvailabilityById, gate, weaponId]);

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

  const modNamesById = useMemo(
    () => Object.fromEntries((catalog.data ?? []).map((m) => [m.id, m.name])),
    [catalog.data],
  );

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

  const stockSpec = useMemo(() => {
    if (!selectedWeapon) return null;
    return weaponSpec(adaptWeapon(selectedWeapon), []);
  }, [selectedWeapon]);

  // Only meaningful for loaded builds; a fresh build is made from the data on hand. Parts that
  // have gone are not counted here: `loadSavedBuild` moved them to `orphaned`, and the orphan
  // banner names them.
  const initialWeaponId = initialBuild?.weaponId;
  const upstreamDriftInfo = useMemo(() => {
    if (!initialWeaponId || !weapons.data) return null;
    return weapons.data.some((w) => w.id === initialWeaponId)
      ? null
      : ({ missingWeapon: true } as const);
  }, [initialWeaponId, weapons.data]);

  const currentBuild = useMemo<BuildV6>(
    () =>
      toBuildPayload(build, {
        name: buildName,
        description: buildDescription,
        // A theorycraft build was not made under the profile, so it never carries one.
        ...(embedProfileOnSave && gate !== null ? { profile: gate } : {}),
      }),
    [build, buildName, buildDescription, embedProfileOnSave, gate],
  );

  const weaponPresets = presets.data?.[weaponId] ?? NO_PRESETS;
  const buildPrice = useMemo(
    () =>
      catalog.data
        ? priceBuild(gate, selectedWeapon, treeData, attachments, byId, weaponPresets)
        : null,
    [catalog.data, gate, selectedWeapon, treeData, attachments, byId, weaponPresets],
  );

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

  // A new build starts from the weapon's preset; loading a saved build or restoring a draft
  // never comes through here, so neither is ever seeded. In progression the seed reads live
  // prices: chosen before they arrive, it is redone once they do, unless edited since.
  function handleWeaponChange(newWeaponId: string) {
    const seed = seedAttachments(presets.data?.[newWeaponId] ?? [], mode, profile);
    dispatch({ type: "changeWeapon", weaponId: newWeaponId, seed });
    pendingSeed.seeded(newWeaponId);
    track("weapon_selected", { weaponId: newWeaponId });
  }

  const replaceAll = (next: Readonly<Record<string, string>>) =>
    dispatch({ type: "replaceAll", attachments: next });
  const undoLast = canUndo(history)
    ? () => {
        setHistory(undo(history));
        pendingSeed.clear();
      }
    : null;
  const commit = pendingSeed.clear;

  return {
    isLoading: snapshot.isLoading || weapons.isLoading || catalog.isLoading || presets.isLoading,
    error: snapshot.error ?? weapons.error ?? catalog.error ?? presets.error,

    weaponOptions,
    weaponId,
    handleWeaponChange,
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
    acceptOptimized: replaceAll,
    commit,
    modNamesById,
    availabilityById,

    spec,
    magazine,
    stockSpec,
    defaultSpec,
    bench,
    currentBuild,
    buildPrice,
    benchPrice,
    prices,

    upstreamDriftInfo,
    dataAsOf: snapshot.data?.dataAsOf ?? null,
  };
}
