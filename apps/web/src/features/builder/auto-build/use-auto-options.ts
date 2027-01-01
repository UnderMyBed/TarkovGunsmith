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
  /** The build the player picked from this run, or `null` until they pick one. */
  readonly selected: AutoPoint | null;
  /** Picks a build of {@link curve} by its key. */
  readonly select: (key: string) => void;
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

/** What the player last asked for each build, by its id, until the page is reloaded. */
export const optionsThisVisit = new Map<string, AutoOptions>();

/**
 * What the player asks of Auto build and what it found. The options start from the build as it is
 * each time Auto build is `open`ed, until the player changes one: then theirs last for the visit.
 * It solves only while it is open, and the answers last for as long as the caller is on screen.
 * Only the gun, the locked parts and the options are searched with: a build that asks for the same
 * asks nothing again.
 */
export function useAutoOptions(
  builder: UseBuilderStateResult,
  bench: BenchParts,
  open: boolean,
  id: string,
): AutoOptionsState {
  const kinds = usePartKinds();
  const [own, setOwn] = useState(() => optionsThisVisit.get(id) ?? null);
  const [start, setStart] = useState<AutoOptions | null>(null);
  const [started, setStarted] = useState(false);
  const [picked, setPicked] = useState<{ input: AutoBuildInput; point: AutoPoint } | null>(null);

  const presets = builder.weaponPresets;
  const pricesReady = builder.prices.state === "ready";
  const reachable = useMemo(() => reachableParts(bench.tree, bench.parts), [bench]);
  const offered = useMemo(
    () => (kinds === undefined ? null : offeredFor(reachable, kinds, bench.tree)),
    [reachable, kinds, bench],
  );
  // What the player can get is not known before prices are: an item nobody lists can't be bought.
  if (open && !started && kinds !== undefined && builder.prices.state !== "loading") {
    const build = builder.resolved?.attachments ?? builder.attachments;
    setStarted(true);
    setStart(optionsFrom(build, reachable, kinds, builder.gate, { ...bench, presets }));
  } else if (!open && started) {
    setStarted(false);
  }
  const options = start && (own ?? start);
  // A locked part is kept, wherever it was locked, so it is no longer one to leave out.
  const lockedIds = builder.locked.map((path) => builder.attachments[path]);
  if (own?.leaveOut.some((part) => lockedIds.includes(part))) {
    setOwn({ ...own, leaveOut: own.leaveOut.filter((part) => !lockedIds.includes(part)) });
  }
  useEffect(() => {
    if (own !== null) optionsThisVisit.set(id, own);
  }, [id, own]);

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
    change: (to) => setOwn((now) => start && to(now ?? start)),
    offered,
    reachable,
    asks: must?.asks ?? NO_ASKS,
    pricesReady,
    budget,
    budgetUnread: budgetText.trim() !== "" && typed === null,
    // A build is picked from one run: asking for something else lets go of it.
    selected: picked !== null && picked.input === input ? picked.point : null,
    select: (key) => {
      const point = curve.find((p) => p.key === key);
      if (point !== undefined && input !== null) setPicked({ input, point });
    },
  };
}
