import { useEffect, useMemo, useState } from "react";
import { adaptWeapon } from "../../data-adapters/adapters.js";
import type { BenchParts } from "../bench/swap-options.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { RUN_TIMEOUT_MS, type AutoBuildInput } from "./goals.js";
import { useAutoBuild, type AutoBuildRun } from "./use-auto-build.js";

/** How long typing in the budget has to stop before it is searched with, in milliseconds. */
const TYPING_MS = 400;

export interface AutoPanelState {
  readonly run: AutoBuildRun;
  /** Whether live prices are in: a budget and every price wait for them. */
  readonly pricesReady: boolean;
  /** Search only what the player can buy. Has no effect without a profile. */
  readonly onlyBuyable: boolean;
  readonly setOnlyBuyable: (on: boolean) => void;
  readonly budgetOn: boolean;
  readonly setBudgetOn: (on: boolean) => void;
  readonly budgetText: string;
  readonly setBudgetText: (text: string) => void;
  /** The limit the answers keep to, in roubles, or `null` for none. */
  readonly budget: number | null;
  /** The limit is on, and what is typed is no amount, so nothing is limited. */
  readonly budgetUnread: boolean;
  /** The key of the build being previewed. */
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

/**
 * The Auto build panel's limits and what it found under them, kept while the bench is on screen so
 * another tab does not lose them. It solves only while the panel is `open`. Only the gun, the locked
 * parts and the limits are searched with, so changing a part that is not locked asks nothing again.
 */
export function useAutoPanel(
  builder: UseBuilderStateResult,
  bench: BenchParts,
  open: boolean,
): AutoPanelState {
  const [onlyBuyable, setOnlyBuyable] = useState(true);
  const [budgetOn, setBudgetOn] = useState(false);
  const [budgetText, setBudgetText] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const typed = budgetOn ? parseBudget(budgetText) : null;
  const [budget, setBudget] = useState<number | null>(null);
  useEffect(() => {
    // Turning the limit off is not typing.
    const wait = setTimeout(() => setBudget(typed), typed === null ? 0 : TYPING_MS);
    return () => clearTimeout(wait);
  }, [typed]);

  // Whose gates the search reads: the profile, or none when parts out of reach count too.
  const gate = onlyBuyable ? builder.gate : null;
  const pricesReady = builder.prices.state === "ready";
  const pricesWait = builder.prices.state === "loading";
  const presets = builder.weaponPresets;
  const locks = JSON.stringify(
    [...builder.locked].sort().map((path) => [path, builder.attachments[path]]),
  );
  const limit = pricesReady ? budget : null;

  const input = useMemo<AutoBuildInput | null>(() => {
    if (pricesWait) return null;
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
        ...(limit === null ? {} : { budgetRub: limit }),
      },
      timeoutMs: RUN_TIMEOUT_MS,
    };
  }, [bench, presets, gate, locks, limit, pricesWait]);

  return {
    run: useAutoBuild(input, open),
    pricesReady,
    onlyBuyable,
    setOnlyBuyable,
    budgetOn,
    setBudgetOn,
    budgetText,
    setBudgetText,
    budget: limit,
    budgetUnread: budgetOn && typed === null,
    selected,
    setSelected,
  };
}
