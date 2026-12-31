import { useId, useMemo, type Ref } from "react";
import { resolveBuild, type WorkbenchAction } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { priceBench } from "../bench/bench-price.js";
import { listNames } from "../bench/areas.js";
import type { BenchParts } from "../bench/swap-options.js";
import { formatRub, totalOf } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import {
  curveDone as isCurveDone,
  failureOf,
  headlineOf,
  scopeLine,
  timeoutsOf,
  type AutoFailure,
} from "./auto-text.js";
import {
  changesBetween,
  curveOf,
  dearestNewPart,
  picksOf,
  pointFor,
  strippedKinds,
  type AutoPick,
  type AutoPoint,
} from "./curve.js";
import { CurveChart } from "./curve-chart.js";
import type { AutoGoal } from "./goals.js";
import { PickCard, type Yours } from "./pick-card.js";
import type { AutoPanelState } from "./use-auto-panel.js";

export interface AutoPanelProps {
  ref?: Ref<HTMLElement>;
  builder: UseBuilderStateResult;
  bench: BenchParts;
  spec: WeaponSpec;
  auto: AutoPanelState;
  nameOf: (itemId: string) => string;
  onUse: (point: AutoPoint) => void;
  /** `name` is what Compare calls the build. */
  onCompare: (point: AutoPoint, name: string) => void;
  onEscape: () => void;
  /** A button here did its work and went: the focus needs somewhere to go. */
  onActed: () => void;
  /** Whether your build works: nothing required missing, nothing clashing. */
  works: boolean;
}

const OTHER_GOALS: readonly { readonly goal: AutoGoal; readonly label: string }[] = [
  { goal: "min-weight", label: "Lightest" },
  { goal: "max-accuracy", label: "Most accurate" },
];

/** The card of a point picked on the chart, which has no name of its own. */
const PICKED = "The one you picked";

const compareName = (label: string) =>
  label === PICKED ? "Auto build" : `Auto build, ${label.charAt(0).toLowerCase()}${label.slice(1)}`;

/** The best builds for this gun around the parts you locked, and what each would change. */
export function AutoPanel({
  ref,
  builder,
  bench,
  spec,
  auto,
  nameOf,
  onUse,
  onCompare,
  onEscape,
  onActed,
  works,
}: AutoPanelProps) {
  const { attachments, gate, resolved, locked } = builder;
  const { run, pricesReady, selected, setSelected } = auto;
  const lockedIds = locked.flatMap((path) => attachments[path] ?? []);
  const dispatch = (action: WorkbenchAction) => {
    builder.dispatch(action);
    onActed();
  };
  const presets = builder.weaponPresets;

  const curve = useMemo(() => curveOf(run.answers), [run.answers]);
  const yours: Yours = {
    attachments: resolved?.attachments ?? attachments,
    spec,
    price: pricesReady ? builder.benchPrice : null,
  };
  const figures = {
    ergonomics: shownErgonomics(spec.ergonomics),
    recoil: spec.verticalRecoil,
  };

  const done = isCurveDone(run);
  const failure = failureOf(run);
  const missed = timeoutsOf(run);
  const picks = done ? picksOf(curve, figures, run.answers) : [];
  const chosen = curve.find((p) => p.key === selected);
  const shown: AutoPick[] =
    chosen === undefined || picks.some((p) => p.point.key === selected)
      ? picks
      : [{ label: PICKED, point: chosen }, ...picks];
  const stripped = strippedKinds(yours.attachments, done ? curve : []);
  const one = stripped.names.length === 1 && stripped.names[0] === "magazine";

  const card = ({ label, point }: AutoPick, accuracy = false) => {
    const { placed } = resolveBuild(bench.tree, point.attachments, bench.parts);
    const parts = placed.map((p) => p.part);
    const price = pricesReady ? priceBench(gate, bench.weapon, parts, presets) : null;
    const total = totalOf(price?.price ?? null);
    const changes = changesBetween(yours.attachments, point.attachments);
    const key = accuracy ? `${label}:${point.key}` : point.key;
    return (
      <PickCard
        key={label}
        title={label}
        point={point}
        yours={yours}
        price={price}
        dearest={
          price === null
            ? null
            : dearestNewPart(changes, yours.attachments, price.price, gate, presets, bench.parts)
        }
        locked={lockedIds}
        overBudget={
          auto.budget === null || total === null || total <= auto.budget
            ? null
            : overBudgetText(auto.budget, auto.onlyBuyable || gate === null)
        }
        tree={bench.tree}
        nameOf={nameOf}
        accuracy={accuracy}
        open={selected === key}
        onToggle={() => setSelected(selected === key ? null : key)}
        onUse={() => onUse(point)}
        onCompare={() => onCompare(point, compareName(label))}
      />
    );
  };

  return (
    // Escape is a shortcut over native controls.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      aria-label="Auto build"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onEscape();
      }}
      className={cn(
        "grid min-h-0 scroll-mt-20 content-start gap-4 rounded-[var(--radius-panel)] px-[18px] pb-[18px] pt-4 [scrollbar-width:thin] lg:scroll-mt-4 lg:overflow-y-auto",
        focusRing,
      )}
    >
      <div>
        <h2 className="text-lg font-semibold leading-snug">
          <span role="status">{headlineOf(run, curve, figures, works)}</span>
        </h2>
        <p className="mt-1.5 text-13 text-[var(--color-muted-foreground)]">
          {scopeLine(locked.length, builder.attachedCount)}
        </p>
      </div>
      <Limits auto={auto} hasProfile={builder.gate !== null} />
      {run.error !== null ? (
        <div role="alert" className="text-sm">
          <p className="text-[var(--color-destructive)]">{run.error}</p>
          <Button variant="secondary" className="mt-2.5 h-11" onClick={run.retry}>
            Try again
          </Button>
        </div>
      ) : failure !== null ? (
        <Failure
          failure={failure}
          auto={auto}
          canWiden={builder.gate !== null && auto.onlyBuyable}
          nameOf={(path) => nameOf(attachments[path] ?? "")}
          dispatch={dispatch}
          onActed={onActed}
        />
      ) : (
        <>
          {(curve.length > 0 || !done) && (
            <CurveChart curve={curve} yours={figures} selected={selected} onSelect={setSelected} />
          )}
          {done && missed > 0 && (
            <p className="text-13 text-[var(--color-worse)]">
              {missed === 1 ? "One search" : `${missed} searches`} ran out of time, so
              {curve.length > 0 ? " the chart has gaps" : " there is nothing to show"}. Locking more
              parts makes {missed === 1 ? "it" : "them"} quicker.
            </p>
          )}
          {stripped.paths.length > 0 && (
            <div className="flex items-start justify-between gap-3 text-13">
              <p className="py-1.5 text-[var(--color-foreground-2)]">
                Some of these leave your {listNames(stripped.names)} off, because{" "}
                {one ? "it doesn't" : "they don't"} help ergonomics or recoil. Lock{" "}
                {one ? "it" : "them"} to keep {one ? "it" : "them"}.
              </p>
              <Button
                variant="secondary"
                className="shrink-0 px-3 text-13 max-lg:h-11"
                onClick={() => dispatch({ type: "setLocks", paths: stripped.paths, locked: true })}
              >
                Lock {one ? "it" : "them"}
              </Button>
            </div>
          )}
          {shown.length > 0 && (
            <ul aria-label="Builds to pick from" className="grid gap-2">
              {shown.map((pick) => card(pick))}
            </ul>
          )}
          <details>
            <summary
              className={cn(
                "w-fit cursor-pointer rounded-[var(--radius)] py-2 text-13 text-[var(--color-primary-text)]",
                focusRing,
              )}
            >
              Other goals
            </summary>
            <ul aria-label="Other goals" className="grid gap-2 pt-1.5">
              {OTHER_GOALS.map(({ goal, label }) => {
                const point = pointFor(goal, run.answers);
                if (point !== null) return card({ label, point }, true);
                return (
                  <li
                    key={label}
                    className="rounded-[var(--radius)] border border-[var(--color-border)] px-3 py-2.5 text-13 text-[var(--color-muted-foreground)]"
                  >
                    <span className="font-semibold">{label}</span>{" "}
                    {run.done ? "The search ran out of time." : "Working it out"}
                  </li>
                );
              })}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}

/** What the search has to keep to. */
function Limits({ auto, hasProfile }: { auto: AutoPanelState; hasProfile: boolean }) {
  const amount = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-13">
      {hasProfile && (
        <Check on={auto.onlyBuyable} onChange={auto.setOnlyBuyable}>
          Only parts I can buy
        </Check>
      )}
      <Check on={auto.budgetOn} onChange={auto.setBudgetOn} disabled={!auto.pricesReady}>
        Budget limit
      </Check>
      {auto.budgetOn && (
        <>
          <label htmlFor={amount} className="sr-only">
            Most to spend, in roubles
          </label>
          <Input
            id={amount}
            inputMode="numeric"
            placeholder="₽400,000"
            value={auto.budgetText}
            onChange={(e) => auto.setBudgetText(e.target.value)}
            aria-invalid={auto.budgetUnread && auto.budgetText.trim() !== ""}
            aria-describedby={auto.budgetUnread ? `${amount}-unread` : undefined}
            className="h-11 w-36 font-mono"
          />
          {auto.budgetUnread && (
            <p id={`${amount}-unread`} className="basis-full text-[var(--color-worse)]">
              Type an amount in roubles. Nothing is limited yet.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Check({
  on,
  onChange,
  disabled = false,
  children,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  children: string;
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 max-lg:min-h-11">
      <input
        type="checkbox"
        checked={on}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className={cn("h-4 w-4 accent-[var(--color-primary)]", focusRing)}
      />
      {children}
    </label>
  );
}

/** Why no build fits the limits, with the limit to loosen. */
function Failure({
  failure,
  auto,
  canWiden,
  nameOf,
  dispatch,
  onActed,
}: {
  failure: AutoFailure;
  auto: AutoPanelState;
  canWiden: boolean;
  /** The name of the part at a path. */
  nameOf: (path: string) => string;
  dispatch: (action: WorkbenchAction) => void;
  onActed: () => void;
}) {
  const unlock = (paths: readonly string[]) => (
    <Button
      key={paths.join()}
      variant="secondary"
      className="h-11"
      onClick={() => dispatch({ type: "setLocks", paths, locked: false })}
    >
      Unlock {listNames(paths.map(nameOf))}
    </Button>
  );
  return (
    <div role="alert" className="text-sm">
      <p>{failureText(failure, canWiden, auto.budget !== null)}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {failure.reason === "lock-conflict" &&
          (failure.alone ? failure.paths.map((path) => unlock([path])) : unlock(failure.paths))}
        {auto.budget !== null && (
          <Button
            variant="secondary"
            className="h-11"
            onClick={() => {
              auto.setBudgetOn(false);
              onActed();
            }}
          >
            Turn off the budget limit
          </Button>
        )}
        {canWiden && (
          <Button
            variant="secondary"
            className="h-11"
            onClick={() => {
              auto.setOnlyBuyable(false);
              onActed();
            }}
          >
            Include parts I can&apos;t buy
          </Button>
        )}
      </div>
    </div>
  );
}

/** The solver's reason, less what it says about running it again: that happens by itself. */
function failureText(failure: AutoFailure, onlyBuyable: boolean, limited: boolean): string {
  if (failure.reason !== "lock-conflict") return failure.message;
  const which = [
    ...(onlyBuyable ? ["you can buy"] : []),
    ...(limited ? ["with a known price"] : []),
  ].join(" ");
  return `No complete build ${which}${which === "" ? "" : " "}keeps every part you locked.`;
}

/**
 * Why a build found inside the limit costs more than it. The solver counts a locked part nobody
 * sells as nothing, where the price pays for the version of the gun that brings it.
 */
function overBudgetText(budget: number, onlyBuyable: boolean): string {
  return onlyBuyable
    ? `Over your ${formatRub(budget)} limit, because a part you locked only comes with a dearer version of the gun.`
    : `Over your ${formatRub(budget)} limit at your trader levels. The search priced it with every trader open.`;
}
