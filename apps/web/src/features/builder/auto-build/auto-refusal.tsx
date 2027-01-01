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
        {budget !== null &&
          change("budget", "Clear the spend limit", (o) => ({ ...o, budgetText: "" }))}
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

/** The solver's reason in the page's words, where its own speak of a budget or a profile. */
function reasonOf(failure: AutoFailure, is: Asked): string {
  const known = is.budget === null ? "" : " with a known price";
  if (failure.reason === "infeasible-budget" && is.budget !== null) {
    return overLimit(failure, is, formatRub(is.budget));
  }
  if (failure.reason === "lock-conflict") {
    const which = among(is.needs, is.leavesOut, "everything else");
    const both = known !== "" && which !== "" ? " and" : "";
    return `No complete build${is.canWiden ? " you can buy" : ""}${known}${both}${which} keeps every part you locked.`;
  }
  // Asking for iron sights leaves every optic out, which is not the player's own doing.
  if (failure.reason === "excluded-conflict" && is.irons) {
    return `Every complete build${known} needs ${is.leavesOut ? "a part you left out, or " : ""}an optic, and with iron sights it can have none.`;
  }
  return failure.message;
}

/** Why no build fits the limit. */
function overLimit(
  { cause }: Extract<AutoFailure, { reason: "infeasible-budget" }>,
  is: Asked,
  limit: string,
): string {
  return cause === "over-budget"
    ? `No build${among(is.needs || is.locks, is.leavesOut, "everything")} fits your ${limit} limit.`
    : `No complete build has a known price, so none can be shown to fit your ${limit} limit.`;
}

/** Which builds a sentence speaks of, to follow "build": the search looks at no others. */
const among = (asked: boolean, leavesOut: boolean, everything: string) =>
  asked ? ` with ${everything} you asked for` : leavesOut ? " without the parts you left out" : "";
