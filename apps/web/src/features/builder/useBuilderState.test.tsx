// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type * as TarkovData from "@tarkov/data";
import {
  DEFAULT_PROFILE,
  type AttachablePart,
  type BuyForEntry,
  type PlayerProfile,
  type PricedPreset,
  type WeaponListItem,
} from "@tarkov/data";
import { useBuilderState, type OpenedBuild, type UseBuilderStateArgs } from "./useBuilderState.js";
import { tinyTree } from "../../test/tiny-tree.js";

// Only the presets matter here, so the game-data hooks are inert and `useWeaponPresets`
// answers whatever the test has set, as it would once its query resolves.
const idleQuery = { data: undefined, isLoading: false, error: null };
let presetsQuery: {
  data: Record<string, PricedPreset[]> | undefined;
  isLoading: boolean;
  error: Error | null;
} = idleQuery;
let weaponsQuery: {
  data: WeaponListItem[] | undefined;
  isLoading: boolean;
  error: Error | null;
} = idleQuery;
let treeQuery: { data: unknown; isLoading: boolean; error: Error | null } = idleQuery;
let catalogQuery: { data: AttachablePart[] | undefined; isLoading: boolean; error: Error | null } =
  idleQuery;
// Live prices: loading (`idleQuery`) until a test sets them ready or failed.
let pricesQuery: { data: { asOf: string } | undefined; isLoading: boolean; error: Error | null } =
  idleQuery;
const PRICES_READY = { data: { asOf: "2026-10-17T00:00:00.000Z" }, isLoading: false, error: null };
vi.mock("@tarkov/data", async () => {
  const actual = await vi.importActual<typeof TarkovData>("@tarkov/data");
  return {
    ...actual,
    useBuilderSnapshot: () => idleQuery,
    useWeaponList: () => weaponsQuery,
    usePartCatalog: () => catalogQuery,
    useWeaponTree: () => treeQuery,
    useWeaponPresets: () => presetsQuery,
    useLivePrices: () => pricesQuery,
  };
});

afterEach(() => {
  cleanup();
  presetsQuery = idleQuery;
  weaponsQuery = idleQuery;
  treeQuery = idleQuery;
  catalogQuery = idleQuery;
  pricesQuery = idleQuery;
});

const WEAPON = "w-m4a1";

function trader(
  name: string,
  minTraderLevel: number,
  priceRUB: number,
  presetId: string,
): BuyForEntry {
  return {
    priceRUB,
    currency: "RUB",
    vendor: {
      __typename: "TraderOffer",
      normalizedName: name,
      minTraderLevel,
      taskUnlock: null,
      trader: { normalizedName: name },
    },
    preset: { id: presetId, normalizedName: presetId },
  };
}

function flea(priceRUB: number): BuyForEntry {
  return {
    priceRUB,
    currency: "RUB",
    vendor: { __typename: "FleaMarket", normalizedName: "flea-market", minPlayerLevel: 0 },
  };
}

function preset(
  id: string,
  isDefault: boolean,
  attachments: Record<string, string>,
  buyFor: BuyForEntry[],
): PricedPreset {
  return { id, name: id, shortName: id, weaponId: WEAPON, isDefault, attachments, buyFor };
}

// The default needs Mechanic LL2; of the two others the profile can buy, the Prapor one is
// cheaper than the flea one, even though the flea one is listed first.
const DEFAULT = preset("default", true, { mod_muzzle: "mod-muzzle", mod_stock: "mod-stock" }, [
  trader("mechanic", 2, 40_000, "default"),
]);
const FLEA = preset("flea", false, { mod_stock: "mod-stock" }, [flea(90_000)]);
const PRAPOR = preset("prapor", false, { mod_muzzle: "mod-muzzle" }, [
  trader("prapor", 1, 50_000, "prapor"),
]);
const PRESETS = { [WEAPON]: [DEFAULT, FLEA, PRAPOR] };

const FLEA_PROFILE: PlayerProfile = { ...DEFAULT_PROFILE, flea: true, level: 20 };

/** A build as its page opens it. */
function opened(
  weaponId: string,
  attachments: Record<string, string> = {},
  orphaned: string[] = [],
): OpenedBuild {
  return {
    build: { version: 6, weaponId, attachments, orphaned, createdAt: "2026-10-16T00:00:00.000Z" },
    locked: [],
    aside: [],
    bought: null,
  };
}

/** Only the two fields the build core reads from a part. */
function part(id: string): AttachablePart {
  return { id, conflictingItems: [], conflictingSlotIds: [] } as unknown as AttachablePart;
}

function args(overrides: Partial<UseBuilderStateArgs> = {}): UseBuilderStateArgs {
  return {
    initial: opened(WEAPON),
    gate: FLEA_PROFILE,
    buildName: "",
    buildDescription: "",
    embedProfileOnSave: false,
    ...overrides,
  };
}

describe("useBuilderState and presets", () => {
  it("keeps the build it opened with when the presets arrive after it", () => {
    presetsQuery = { data: undefined, isLoading: true, error: null };
    const kept = { mod_muzzle: "mod-muzzle" };
    const { result, rerender } = renderHook(() =>
      useBuilderState(args({ initial: opened(WEAPON, kept) })),
    );
    expect(result.current.isLoading).toBe(true);

    presetsQuery = { data: PRESETS, isLoading: false, error: null };
    rerender();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.attachments).toEqual(kept);
  });

  it("keeps a loaded build's orphans when a preset is applied", () => {
    presetsQuery = { data: PRESETS, isLoading: false, error: null };
    treeQuery = {
      data: tinyTree(WEAPON, [
        { nameId: "mod_muzzle", items: ["mod-muzzle"] },
        { nameId: "mod_stock", items: ["mod-stock"] },
      ]),
      isLoading: false,
      error: null,
    };
    catalogQuery = { data: [part("mod-muzzle"), part("mod-stock")], isLoading: false, error: null };
    const { result } = renderHook(() =>
      useBuilderState(args({ initial: opened(WEAPON, {}, ["gone"]) })),
    );
    act(() => result.current.applyPreset(DEFAULT.attachments));
    expect(result.current.attachments).toEqual(DEFAULT.attachments);
    expect(result.current.orphaned).toEqual(["gone"]);

    act(() => result.current.dispatch({ type: "dismissOrphaned" }));
    expect(result.current.orphaned).toEqual([]);
  });

  it("throws a refused action to its caller and keeps rendering the build as it was", () => {
    const kept = { mod_muzzle: "mod-muzzle" };
    const { result } = renderHook(() => useBuilderState(args({ initial: opened(WEAPON, kept) })));
    // The tree has not loaded, so there is nothing to check the attachment against.
    expect(() =>
      result.current.dispatch({ type: "fit", path: "mod_stock", itemId: "mod-stock" }),
    ).toThrow(/No slot tree for weapon/);
    expect(result.current.attachments).toEqual(kept);
  });

  it("joins the presets' error into the Builder's", () => {
    const error = new Error("presets down");
    presetsQuery = { data: undefined, isLoading: false, error };
    const { result } = renderHook(() => useBuilderState(args()));
    expect(result.current.error).toBe(error);
  });
});

describe("useBuilderState undo", () => {
  const loaded = () => {
    presetsQuery = { data: PRESETS, isLoading: false, error: null };
    pricesQuery = PRICES_READY;
    treeQuery = {
      data: tinyTree(WEAPON, [
        { nameId: "mod_muzzle", items: ["mod-muzzle"] },
        { nameId: "mod_stock", items: ["mod-stock"] },
      ]),
      isLoading: false,
      error: null,
    };
    catalogQuery = { data: [part("mod-muzzle"), part("mod-stock")], isLoading: false, error: null };
  };

  it("takes back one change at a time, down to the build it started from", () => {
    loaded();
    const { result } = renderHook(() =>
      useBuilderState(args({ initial: opened(WEAPON, { mod_muzzle: "mod-muzzle" }) })),
    );
    expect(result.current.undo).toBeNull();
    act(() => result.current.dispatch({ type: "fit", path: "mod_stock", itemId: "mod-stock" }));
    act(() => result.current.dispatch({ type: "toggleLock", path: "mod_stock" }));
    act(() => result.current.dispatch({ type: "takeOff", path: "mod_muzzle" }));
    expect(result.current.aside.map((p) => p.itemId)).toEqual(["mod-muzzle"]);

    act(() => result.current.undo?.());
    expect(result.current.aside).toEqual([]);
    expect(result.current.locked).toEqual(["mod_stock"]);
    act(() => result.current.undo?.());
    expect(result.current.locked).toEqual([]);
    act(() => result.current.undo?.());
    expect(result.current.attachments).toEqual({ mod_muzzle: "mod-muzzle" });
    expect(result.current.undo).toBeNull();
  });
});

describe("useBuilderState gate", () => {
  const STOCK = {
    ...part("mod-stock"),
    buyFor: [trader("mechanic", 4, 9_000, "x")],
    types: ["mods"],
  } as unknown as AttachablePart;

  it("gives every part its availability under the gate the price uses", () => {
    catalogQuery = { data: [STOCK], isLoading: false, error: null };
    let gate: UseBuilderStateArgs["gate"] = FLEA_PROFILE;
    const { result, rerender } = renderHook(() => useBuilderState(args({ gate })));
    expect(result.current.availabilityById.get("mod-stock")).toMatchObject({ available: false });
    gate = null;
    rerender();
    expect(result.current.availabilityById.get("mod-stock")).toMatchObject({
      available: true,
      priceRUB: 9_000,
    });
  });

  it("carries the profile with a build only when it was made under one", () => {
    let gate: UseBuilderStateArgs["gate"] = FLEA_PROFILE;
    const { result, rerender } = renderHook(() =>
      useBuilderState(args({ gate, embedProfileOnSave: true })),
    );
    expect(result.current.currentBuild.profileSnapshot).toEqual(FLEA_PROFILE);
    gate = null;
    rerender();
    expect(result.current.currentBuild.profileSnapshot).toBeUndefined();
  });
});
