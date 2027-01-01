import { useId, useMemo, useState, type Ref } from "react";
import { resolveBuild, type WorkbenchAction } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { priceBench } from "../bench/bench-price.js";
import { listNames } from "../bench/areas.js";
import type { BenchParts } from "../bench/swap-options.js";
import { formatRub, totalOf } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { failureOf, headlineOf, scopeLine, timeoutsOf, type AutoFailure } from "./auto-text.js";
import {
  changesBetween,
  curveOf,
  dearestNewPart,
  picksOf,
  strippedKinds,
  type AutoPick,
  type AutoPoint,
} from "./curve.js";
import { CurveChart } from "./curve-chart.js";
import { PickCard, type Yours } from "./pick-card.js";
import type { AutoOptionsState } from "./use-auto-options.js";

export interface AutoPanelProps {
  ref?: Ref<HTMLElement>;
  builder: UseBuilderStateResult;
  bench: BenchParts;
  spec: WeaponSpec;
  auto: AutoOptionsState;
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
  const onlyBuyable = auto.options?.onlyBuyable ?? true;
  const [budgetOn, setBudgetOn] = useState((auto.options?.budgetText ?? "") !== "");
  const setBudget = (on: boolean) => {
    setBudgetOn(on);
    auto.change((o) => ({ ...o, budgetText: "" }));
  };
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

  const { done } = run;
  const failure = failureOf(run);
  const missed = timeoutsOf(run);
  const picks = done ? picksOf(curve, run.answers) : [];
  const chosen = curve.find((p) => p.key === selected);
  const shown: AutoPick[] =
    chosen === undefined || picks.some((p) => p.point.key === selected)
      ? picks
      : [{ label: PICKED, point: chosen }, ...picks];
  const stripped = strippedKinds(yours.attachments, done ? curve : []);
  const one = stripped.names.length === 1 && stripped.names[0] === "magazine";

  const card = ({ label, point }: AutoPick) => {
    const { placed } = resolveBuild(bench.tree, point.attachments, bench.parts);
    const parts = placed.map((p) => p.part);
    const price = pricesReady ? priceBench(gate, bench.weapon, parts, presets) : null;
    const total = totalOf(price?.price ?? null);
    const changes = changesBetween(yours.attachments, point.attachments);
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
            : overBudgetText(auto.budget, onlyBuyable || gate === null)
        }
        tree={bench.tree}
        nameOf={nameOf}
        open={selected === point.key}
        onToggle={() => setSelected(selected === point.key ? null : point.key)}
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
      <Limits
        auto={auto}
        hasProfile={builder.gate !== null}
        budgetOn={budgetOn}
        onBudget={setBudget}
      />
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
          canWiden={builder.gate !== null && onlyBuyable}
          nameOf={(path) => nameOf(attachments[path] ?? "")}
          dispatch={dispatch}
          onNoBudget={() => setBudget(false)}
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
        </>
      )}
    </section>
  );
}

/** What the search has to keep to. */
function Limits({
  auto,
  hasProfile,
  budgetOn,
  onBudget,
}: {
  auto: AutoOptionsState;
  hasProfile: boolean;
  budgetOn: boolean;
  onBudget: (on: boolean) => void;
}) {
  const amount = useId();
  const text = auto.options?.budgetText ?? "";
  const unread = budgetOn && (text.trim() === "" || auto.budgetUnread);
  const setText = (budgetText: string) => auto.change((o) => ({ ...o, budgetText }));
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-13">
      {hasProfile && (
        <Check
          on={auto.options?.onlyBuyable ?? true}
          onChange={(onlyBuyable) => auto.change((o) => ({ ...o, onlyBuyable }))}
        >
          Only parts I can buy
        </Check>
      )}
      <Check on={budgetOn} onChange={onBudget} disabled={!auto.pricesReady}>
        Budget limit
      </Check>
      {budgetOn && (
        <>
          <label htmlFor={amount} className="sr-only">
            Most to spend, in roubles
          </label>
          <Input
            id={amount}
            inputMode="numeric"
            placeholder="₽400,000"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={auto.budgetUnread}
            aria-describedby={unread ? `${amount}-unread` : undefined}
            className="h-11 w-36 font-mono"
          />
          {unread && (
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
  onNoBudget,
  onActed,
}: {
  failure: AutoFailure;
  auto: AutoOptionsState;
  canWiden: boolean;
  /** The name of the part at a path. */
  nameOf: (path: string) => string;
  dispatch: (action: WorkbenchAction) => void;
  onNoBudget: () => void;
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
        {failure.reason === "needs-conflict" &&
          failure.needs.map((i) => (
            <Button
              key={i}
              variant="secondary"
              className="h-11"
              onClick={() => {
                auto.change(auto.asks[i]!.clear);
                onActed();
              }}
            >
              Don&apos;t ask for {auto.asks[i]!.label}
            </Button>
          ))}
        {auto.budget !== null && (
          <Button
            variant="secondary"
            className="h-11"
            onClick={() => {
              onNoBudget();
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
              auto.change((o) => ({ ...o, onlyBuyable: false }));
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
