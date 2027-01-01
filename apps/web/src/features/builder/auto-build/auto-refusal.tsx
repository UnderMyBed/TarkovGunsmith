import type { ReactNode } from "react";
import type { WorkbenchAction } from "@tarkov/data";
import { Button } from "@tarkov/ui";
import { listNames } from "../bench/areas.js";
import type { AutoOptions } from "./auto-options.js";
import type { AutoFailure } from "./auto-text.js";
import type { AutoOptionsState } from "./use-auto-options.js";

/** Why no build fits, with a button for everything that could be asked less strictly. */
export function AutoRefusal({
  failure,
  auto,
  hasProfile,
  nameAt,
  dispatch,
  onActed,
}: {
  failure: AutoFailure;
  auto: AutoOptionsState;
  hasProfile: boolean;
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
  const blamed = failure.reason === "needs-conflict" || failure.reason === "excluded-conflict";

  return (
    <div role="alert" className="mt-3 text-sm">
      <p>{reasonOf(failure, { canWiden, limited: budget !== null, irons, leavesOut })}</p>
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
            ? named.map((ask) => change(ask.label, `Don't ask for ${ask.label}`, ask.clear))
            : change("all", "Ask for none of these", (o) =>
                named.reduce((now, ask) => ask.clear(now), o),
              ))}
        {failure.reason === "excluded-conflict" &&
          leavesOut &&
          change("leaveOut", "Allow the parts you left out", (o) => ({ ...o, leaveOut: [] }))}
        {blamed &&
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

/** The solver's reason, less what it says about running it again: that happens by itself. */
function reasonOf(
  failure: AutoFailure,
  is: {
    readonly canWiden: boolean;
    readonly limited: boolean;
    readonly irons: boolean;
    readonly leavesOut: boolean;
  },
): string {
  const known = is.limited ? " with a known price" : "";
  if (failure.reason === "lock-conflict") {
    return `No complete build${is.canWiden ? " you can buy" : ""}${known} keeps every part you locked.`;
  }
  // Asking for iron sights leaves every optic out, which is not the player's own doing.
  if (failure.reason === "excluded-conflict" && is.irons) {
    return `Every complete build${known} needs ${is.leavesOut ? "a part you left out, or " : ""}an optic, and with iron sights it can have none.`;
  }
  return failure.message;
}
