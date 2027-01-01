import { useEffect, useMemo, useState } from "react";
import { usePartKinds, type AttachablePart } from "@tarkov/data";
import { adaptWeapon } from "../../data-adapters/adapters.js";
import type { BenchParts } from "../bench/swap-options.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import {
  asksOf,
  excludedBy,
  offeredFor,
  optionsFrom,
  reachableParts,
  type Ask,
  type AutoOptions,
  type Offered,
} from "./auto-options.js";
import { curveOf, type AutoPoint } from "./curve.js";
import { RUN_TIMEOUT_MS, type AutoBuildInput } from "./goals.js";
import { useAutoBuild, type AutoBuildRun } from "./use-auto-build.js";

/** How long typing in the budget has to stop before it is searched with, in milliseconds. */
const TYPING_MS = 400;

export interface AutoOptionsState {
  /** What was found under the options as they are now, never under earlier ones. */
  readonly run: AutoBuildRun;
  /** The builds {@link run} has found so far. */
  readonly curve: readonly AutoPoint[];
  /** `null` until Auto build is first opened and prices have loaded or failed. */
  readonly options: AutoOptions | null;
  /** Does nothing while `options` is `null`. */
  readonly change: (to: (options: AutoOptions) => AutoOptions) => void;
  /** What this gun can be asked for, or `null` until the game data has loaded. */
  readonly offered: Offered | null;
  /** Every part the gun can take. */
  readonly reachable: readonly AttachablePart[];
  /** The must-haves, by the index a refusal names them with. */
  readonly asks: readonly Ask[];
  /** Whether live prices are in: a budget and every price wait for them. */
  readonly pricesReady: boolean;
  /** The limit the answers keep to, in roubles, or `null` for none. */
  readonly budget: number | null;
  /** What is typed as a budget is no amount, so nothing is limited. */
  readonly budgetUnread: boolean;
  /** The key of the build the player picked, or `null` until they pick one. */
  readonly selected: string | null;
  readonly setSelected: (key: string | null) => void;
}

/**
 * Roubles as typed, "₽400 000", "400,000", "400.000" or "400k", or `null` for anything that is no
 * amount. A point is only read where it cannot be mistaken: between thousands, or before a "k".
 */
export function parseBudget(text: string): number | null {
  const typed = text.replace(/[₽,\s]/g, "").toLowerCase();
  const thousands = /^(\d{1,9}(?:\.\d+)?)k$/.exec(typed);
  const digits = /^\d{1,3}(\.\d{3})+$/.test(typed) ? typed.replaceAll(".", "") : typed;
  const amount =
    thousands !== null
      ? Math.round(Number(thousands[1]) * 1000)
      : /^\d{1,12}$/.test(digits)
        ? Number(digits)
        : 0;
  return amount > 0 ? amount : null;
}

const NO_ASKS: readonly Ask[] = [];

/**
 * What the player asks of Auto build and what it found, kept for as long as the caller is on
 * screen. The options start from the build as it is when Auto build is first `open`, and it solves
 * only while it is. Only the gun, the locked parts and the options are searched with, so changing a
 * part that is not locked asks nothing again.
 */
export function useAutoOptions(
  builder: UseBuilderStateResult,
  bench: BenchParts,
  open: boolean,
): AutoOptionsState {
  const kinds = usePartKinds();
  const [options, setOptions] = useState<AutoOptions | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const presets = builder.weaponPresets;
  const pricesReady = builder.prices.state === "ready";
  const reachable = useMemo(() => reachableParts(bench.tree, bench.parts), [bench]);
  const offered = useMemo(
    () => (kinds === undefined ? null : offeredFor(reachable, kinds, bench.tree)),
    [reachable, kinds, bench],
  );
  // What the player can get is not known before prices are: an item nobody lists can't be bought.
  if (options === null && open && kinds !== undefined && builder.prices.state !== "loading") {
    const build = builder.resolved?.attachments ?? builder.attachments;
    setOptions(optionsFrom(build, reachable, kinds, builder.gate, { ...bench, presets }));
  }

  const budgetText = options?.budgetText ?? "";
  const typed = parseBudget(budgetText);
  const [settled, setSettled] = useState<number | null>(null);
  useEffect(() => {
    if (typed === null) return;
    const wait = setTimeout(() => setSettled(typed), TYPING_MS);
    return () => clearTimeout(wait);
  }, [typed]);
  const budget = pricesReady ? typed : null;
  // Nothing is searched for, or shown, while an amount is still being typed.
  const typing = budget !== null && budget !== settled;

  // Whose gates the search reads: the profile, or none when parts out of reach count too.
  const gate = (options?.onlyBuyable ?? true) ? builder.gate : null;
  const locks = JSON.stringify(
    [...builder.locked].sort().map((path) => [path, builder.attachments[path]]),
  );
  // By value, so that typing a budget, or picking what was already picked, asks nothing again.
  const wanted = JSON.stringify(options && { ...options, budgetText: "" });
  const must = useMemo(() => {
    const from = JSON.parse(wanted) as AutoOptions | null;
    if (from === null || kinds === undefined) return null;
    return {
      asks: asksOf(from, reachable, kinds),
      excluded: excludedBy(from, reachable, kinds, bench.tree),
    };
  }, [wanted, reachable, kinds, bench]);

  const input = useMemo<AutoBuildInput | null>(() => {
    if (must === null || typing) return null;
    return {
      weapon: adaptWeapon(bench.weapon),
      weaponItem: bench.weapon,
      presets,
      slotTree: bench.tree,
      parts: [...bench.parts.values()],
      constraints: {
        profile: gate,
        pinnedSlots: new Map(),
        lockedSlots: new Map(JSON.parse(locks) as [string, string][]),
        needs: must.asks.map((a) => a.ids),
        excluded: must.excluded,
        ...(budget === null ? {} : { budgetRub: budget }),
      },
      timeoutMs: RUN_TIMEOUT_MS,
    };
  }, [bench, presets, gate, locks, must, budget, typing]);

  const run = useAutoBuild(input, open);
  const curve = useMemo(() => curveOf(run.answers), [run.answers]);

  return {
    run,
    curve,
    options,
    change: (to) => setOptions((now) => now && to(now)),
    offered,
    reachable,
    asks: must?.asks ?? NO_ASKS,
    pricesReady,
    budget,
    budgetUnread: budgetText.trim() !== "" && typed === null,
    selected,
    setSelected,
  };
}
