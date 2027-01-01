import type { ReactNode } from "react";
import type { WorkbenchAction } from "@tarkov/data";
import { Button } from "@tarkov/ui";
import { listNames } from "../bench/areas.js";
import { formatRub } from "../build-price.js";
import type { AutoOptions } from "./auto-options.js";
import type { AutoFailure } from "./auto-text.js";
import type { AutoOptionsState } from "./use-auto-options.js";

/** Why no build fits, with a button for everything that could be asked less strictly. */
export function AutoRefusal({
  failure,
  auto,
  hasProfile,
  locks,
  nameAt,
  dispatch,
  onActed,
}: {
  failure: AutoFailure;
  auto: AutoOptionsState;
  hasProfile: boolean;
  /** How many parts of the build are locked. */
  locks: number;
  /** The name of your part at a path. */
  nameAt: (path: string) => string;
  dispatch: (action: WorkbenchAction) => void;
  /** A button here did its work and went: the focus needs somewhere to go. */
  onActed: () => void;
}) {
  const { asks, budget, options } = auto;
  const irons = options?.sight === "irons";
  const leavesOut = (options?.leaveOut.length ?? 0) > 0;
  const canWiden = hasProfile && options?.onlyBuyable === true;
  const button = (key: string, children: ReactNode, act: () => void) => (
    <Button
      key={key}
      variant="secondary"
      className="h-auto min-h-11 whitespace-normal py-2 text-left"
      onClick={() => {
        act();
        onActed();
      }}
    >
      {children}
    </Button>
  );
  const change = (key: string, children: ReactNode, to: (o: AutoOptions) => AutoOptions) =>
    button(key, children, () => auto.change(to));
  const unlock = (paths: readonly string[]) =>
    button(paths.join(), `Unlock ${listNames(paths.map(nameAt))}`, () =>
      dispatch({ type: "setLocks", paths, locked: false }),
    );
  const named = failure.reason === "needs-conflict" ? failure.needs.map((i) => asks[i]!) : [];
  // Only one cause is named, but what is left out may be what stands in its way.
  const conflict =
    failure.reason === "lock-conflict" ||
    failure.reason === "needs-conflict" ||
    failure.reason === "excluded-conflict";
  // The other refusals hold however much is spent.
  const limits = budget !== null && (conflict || failure.reason === "infeasible-budget");

  return (
    <div role="alert" className="mt-3 text-sm">
      <p>
        {reasonOf(failure, {
          canWiden,
          budget,
          irons,
          leavesOut,
          needs: asks.length > 0,
          locks: locks > 0,
        })}
      </p>
      {failure.reason === "needs-conflict" && !failure.alone && (
        <p className="mt-1.5">
          These have to go together: {listNames(named.map((ask) => ask.label))}.
        </p>
      )}
      {failure.reason === "needs-conflict" && failure.locksToo && (
        <p className="mt-1.5">
          The parts you locked get in the way as well, so some of them may have to be unlocked after
          that.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {failure.reason === "lock-conflict" &&
          (failure.alone ? failure.paths.map((path) => unlock([path])) : unlock(failure.paths))}
        {failure.reason === "needs-conflict" &&
          (failure.alone
            ? named.map((ask) =>
                change(ask.label, `Don't ${ask.kept ? "keep" : "ask for"} ${ask.label}`, ask.clear),
              )
            : change("all", "Ask for none of these", (o) =>
                named.reduce((now, ask) => ask.clear(now), o),
              ))}
        {conflict &&
          leavesOut &&
          change("leaveOut", "Allow the parts you left out", (o) => ({ ...o, leaveOut: [] }))}
        {conflict &&
          irons &&
          !named.some((ask) => ask.label === "iron sights") &&
          change("irons", "Don't ask for iron sights", (o) => ({ ...o, sight: "any" }))}
        {limits && change("budget", "Clear the spend limit", (o) => ({ ...o, budgetText: "" }))}
        {canWiden &&
          change("widen", "Include parts I can't buy", (o) => ({ ...o, onlyBuyable: false }))}
      </div>
    </div>
  );
}

interface Asked {
  readonly canWiden: boolean;
  readonly budget: number | null;
  readonly irons: boolean;
  readonly leavesOut: boolean;
  /** Something has to be on every build. */
  readonly needs: boolean;
  readonly locks: boolean;
}

/**
 * The solver's reason in the page's words. Each sentence names what was searched: with "Only parts
 * I can buy" on, and under a limit, there may be builds the search did not look at.
 */
function reasonOf(failure: AutoFailure, is: Asked): string {
  const buy = is.canWiden ? " you can buy" : "";
  const known = is.budget === null ? "" : is.canWiden ? " at a known price" : " with a known price";
  // What was asked for already covers the parts left out.
  const none = (asked: boolean) =>
    `${is.leavesOut && !asked ? `${WITHOUT} no` : "No"} complete build${buy}${known}`;
  switch (failure.reason) {
    case "infeasible-budget":
      return overLimit(failure, is, buy);
    case "lock-conflict":
      return `${none(is.needs)}${is.needs ? " has everything else you asked for and" : ""} keeps every part you locked.`;
    case "needs-conflict":
      return `${none(false)} has everything you asked for.`;
    case "excluded-conflict": {
      const every = `Every complete build${buy}${known} needs`;
      // Asking for iron sights leaves every optic out, which is not the player's own doing.
      if (!is.irons) return `${every} a part you left out.`;
      return is.leavesOut
        ? `${every} a part you left out or an optic, and with iron sights it can have no optic.`
        : `${every} an optic, and with iron sights it can have none.`;
    }
    case "no-valid-combinations":
      return `Every complete build${buy} has parts that can't be fitted together.`;
    default:
      return failure.message;
  }
}

/** Why no build fits the limit. */
function overLimit(
  failure: Extract<AutoFailure, { reason: "infeasible-budget" }>,
  is: Asked,
  buy: string,
): string {
  const limit = `your ${formatRub(is.budget ?? 0)} limit`;
  if (failure.cause !== "over-budget") {
    return `No complete build${buy} has a known price, so none can be shown to fit ${limit}.`;
  }
  const costs = `${formatRub(failure.cheapest)}, over ${limit}.`;
  if (failure.of === "gun") return `The gun alone costs ${is.canWiden ? "you " : ""}${costs}`;
  if (is.needs || is.locks) {
    return `The cheapest build${buy} with everything you asked for costs ${costs}`;
  }
  return `${is.leavesOut ? `${WITHOUT} the` : "The"} cheapest build${buy} costs ${costs}`;
}

const WITHOUT = "Without the parts you left out,";
