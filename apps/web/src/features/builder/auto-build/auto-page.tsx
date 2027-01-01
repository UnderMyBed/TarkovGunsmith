import { useCallback, useRef } from "react";
import { itemAvailability, resolveBuild } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, Skeleton, cn, focusRing } from "@tarkov/ui";
import { priceBench } from "../bench/bench-price.js";
import { parentPath } from "../bench/areas.js";
import type { BenchParts } from "../bench/swap-options.js";
import { lacksBarrel } from "../bench/warnings.js";
import { coversOf } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import { oneDecimal } from "../figures.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { AutoOptionsForm } from "./auto-options-form.js";
import { AutoParts } from "./auto-parts.js";
import { AutoRefusal } from "./auto-refusal.js";
import { AutoResult } from "./auto-result.js";
import { newPartsLine, partRows } from "./auto-rows.js";
import { aboutOf, failureOf, headlineOf, timeoutsOf } from "./auto-text.js";
import { CurveChart, figuresText } from "./curve-chart.js";
import { balancedOf, picksOf, strippedKinds, type AutoPick, type AutoPoint } from "./curve.js";
import type { AutoOptionsState } from "./use-auto-options.js";

export interface AutoPageProps {
  builder: UseBuilderStateResult;
  bench: BenchParts;
  spec: WeaponSpec;
  auto: AutoOptionsState;
  /** Make these parts the build. */
  onUse: (attachments: Readonly<Record<string, string>>) => void;
  /** Open these parts as a new build called `name`. `false` when the browser won't store it. */
  onNewBuild: (attachments: Readonly<Record<string, string>>, name: string) => boolean;
  /** Compare the build with another one for the same gun, called `name`. */
  onCompare: (attachments: Readonly<Record<string, string>>, name: string) => void;
}

/** What a build is called that is none of the named ones. */
const PICKED = "The one you picked";
const FOUND = "A build we found";

const HEADING = "text-15 font-semibold leading-snug";
const PANEL =
  "min-w-0 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] p-3 sm:p-4";

/** What a build is called once it stands on its own, in Compare or among your builds. */
const nameFor = (title: string) =>
  title === PICKED || title === FOUND
    ? "Auto build"
    : `Auto build, ${title.charAt(0).toLowerCase()}${title.slice(1)}`;

/**
 * Auto build: what the player asks for, the best builds that have it, and the one they chose
 * against theirs. A build is chosen by itself once every build is in, so nothing moves while they
 * come; a point can be picked as soon as it is there.
 */
export function AutoPage({
  builder,
  bench,
  spec,
  auto,
  onUse,
  onNewBuild,
  onCompare,
}: AutoPageProps) {
  const { gate } = builder;
  const { parts, weapon } = bench;
  const { run, curve, selected } = auto;
  const headline = useRef<HTMLHeadingElement>(null);
  const toHeadline = () => headline.current?.focus();
  const nameOf = useCallback(
    (id: string) => (id === weapon.id ? weapon.shortName : (parts.get(id)?.shortName ?? id)),
    [weapon, parts],
  );

  const failure = failureOf(run);
  const stopped = run.error !== null || failure !== null;
  const complete = run.done && !stopped;
  const picks = complete ? picksOf(curve, run.answers) : [];
  const first = complete ? (balancedOf(curve) ?? picks[0]?.point ?? curve[0]) : undefined;
  // One that a later build beats stays until the run ends, rather than going while it is read.
  const own =
    selected !== null && (!run.done || curve.some((p) => p.key === selected.key)) ? selected : null;
  const chosen = own ?? first;
  const title =
    picks.find((p) => p.point.key === chosen?.key)?.label ?? (own !== null ? PICKED : FOUND);
  const waiting = chosen === undefined && !stopped && !run.done;
  const leaveOut = auto.options?.leaveOut ?? [];
  const details = chosen && detailsOf(builder, bench, spec, auto.pricesReady, chosen, leaveOut);
  const missed = timeoutsOf(run);

  return (
    <div className="grid gap-3 sm:grid-cols-[292px_minmax(0,1fr)] sm:grid-rows-[auto_auto_1fr] sm:items-start sm:gap-4 lg:grid-cols-[292px_minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr]">
      <div className="min-w-0 sm:row-span-2">
        <AutoOptionsForm auto={auto} builder={builder} nameOf={nameOf} />
      </div>
      <section
        aria-label="Best builds"
        className={cn(
          PANEL,
          "@container sm:col-start-2 sm:row-start-1",
          // Nothing is picked, so the column beside it is free.
          stopped && "lg:col-end-4",
        )}
      >
        <h2
          ref={headline}
          tabIndex={-1}
          className={cn("rounded-[var(--radius)] text-15 font-semibold leading-snug", focusRing)}
        >
          {headlineOf(run, curve)}
        </h2>
        {run.error !== null ? (
          <div role="alert" className="mt-3 text-sm">
            <p>Something went wrong while finding builds. Your build hasn&apos;t changed.</p>
            <Button
              variant="secondary"
              className="mt-3 h-11"
              onClick={() => {
                run.retry();
                toHeadline();
              }}
            >
              Try again
            </Button>
          </div>
        ) : failure !== null ? (
          <AutoRefusal
            failure={failure}
            auto={auto}
            hasProfile={gate !== null}
            locks={builder.locked.length}
            nameAt={(path) => nameOf(builder.attachments[path] ?? "")}
            dispatch={builder.dispatch}
            onActed={toHeadline}
          />
        ) : (
          <>
            <p className="text-13 text-[var(--color-muted-foreground)]">
              {aboutOf(run, curve)}
              <span className="@min-[22.5rem]:hidden">
                {" "}
                Recoil runs up the side, lowest at the top.
              </span>
            </p>
            {(!run.done || (curve.length > 1 && picks.length > 0)) && (
              <Picks picks={picks} chosen={chosen?.key ?? null} onPick={auto.select} />
            )}
            <CurveChart
              curve={curve}
              yours={{
                ergonomics: shownErgonomics(spec.ergonomics),
                recoil: spec.verticalRecoil,
              }}
              selected={chosen?.key ?? null}
              onSelect={auto.select}
            />
            {run.done && missed > 0 && (
              <p className="mt-2 text-13 text-[var(--color-worse)]">
                {missed === 1 ? "One search" : `${missed} searches`} ran out of time, so
                {curve.length > 0 ? " the chart has gaps" : " there is nothing to show"}. Keeping
                more parts makes {missed === 1 ? "it" : "them"} quicker.
              </p>
            )}
          </>
        )}
      </section>
      {(waiting || details !== undefined) && (
        <section
          aria-label="The build you picked"
          className={cn(
            PANEL,
            "sm:col-start-1 sm:row-start-3 lg:col-start-3 lg:row-start-1 min-[85rem]:top-4 min-[85rem]:row-end-3 min-[85rem]:[@media(min-height:44rem)]:sticky",
          )}
        >
          {chosen === undefined || details === undefined ? (
            <>
              <h2 className={HEADING}>A build against yours</h2>
              <p className="mt-1 min-h-[2lh] text-13 text-[var(--color-muted-foreground)]">
                One shows here once every build is in.
                {curve.length > 0 && " Pick a point to see one sooner."}
              </p>
              <Skeleton rows={6} height="1.25rem" className="mt-3" />
              <Skeleton rows={3} height="2.75rem" className="mt-5" />
            </>
          ) : (
            <AutoResult
              key={chosen.key}
              title={title}
              yours={details.yours}
              theirs={details.theirs}
              same={details.same}
              newParts={newPartsLine(details.rows)}
              locked={builder.locked.flatMap((path) => builder.attachments[path] ?? [])}
              budget={auto.budget}
              onlyBuyable={gate === null || auto.options?.onlyBuyable === true}
              stripped={details.stripped.names}
              nameOf={nameOf}
              onLockStripped={() => {
                builder.dispatch({ type: "setLocks", paths: details.stripped.paths, locked: true });
                toHeadline();
              }}
              onUse={() => onUse(chosen.attachments)}
              onNewBuild={() => onNewBuild(chosen.attachments, nameFor(title))}
              onCompare={() => onCompare(chosen.attachments, nameFor(title))}
            />
          )}
        </section>
      )}
      {(waiting || details !== undefined) && (
        <section
          aria-label="Parts in this build"
          className={cn(
            PANEL,
            "@container sm:col-start-2 sm:row-start-2 sm:row-end-4 lg:col-end-4 lg:row-end-3 min-[85rem]:col-end-3",
          )}
        >
          <h2 className={HEADING}>Parts in this build</h2>
          <p className="text-13 text-[var(--color-muted-foreground)]">
            Next to each part: what it does to ergonomics and to recoil.
          </p>
          {details === undefined ? (
            <Skeleton rows={6} height="2.75rem" className="mt-3" />
          ) : (
            <AutoParts rows={details.rows} parts={parts} locked={builder.locked} />
          )}
        </section>
      )}
    </div>
  );
}

/** All the page says of a build: its parts, its price, and how it stands against yours. */
function detailsOf(
  builder: UseBuilderStateResult,
  { tree, parts, weapon }: BenchParts,
  spec: WeaponSpec,
  pricesReady: boolean,
  { attachments, spec: theirs }: AutoPoint,
  leaveOut: readonly string[],
) {
  const { gate, weaponPresets: presets, availabilityById } = builder;
  const mine = builder.resolved?.attachments ?? builder.attachments;
  const on = resolveBuild(tree, attachments, parts).placed.map((p) => p.part);
  const price = pricesReady ? priceBench(gate, weapon, on, presets) : null;
  const paths = Object.keys(attachments);
  const isLeftOut = (path: string | null): boolean =>
    path !== null && (leaveOut.includes(mine[path] ?? "") || isLeftOut(parentPath(path)));
  return {
    rows: partRows(
      tree,
      mine,
      attachments,
      coversOf(price?.price ?? null, presets),
      (id) => availabilityById.get(id) ?? itemAvailability(parts.get(id)!, gate),
    ),
    yours: {
      spec,
      price: pricesReady ? builder.benchPrice : null,
      barrelless: lacksBarrel(tree, mine, presets),
    },
    theirs: { spec: theirs, price, barrelless: lacksBarrel(tree, attachments, presets) },
    same:
      paths.length === Object.keys(mine).length &&
      paths.every((path) => mine[path] === attachments[path]),
    // What the player left out is off because they said so, with all that sits on it.
    stripped: strippedKinds(
      Object.fromEntries(Object.entries(mine).filter(([path]) => !isLeftOut(path))),
      [{ attachments }],
    ),
  };
}

/** The tiles shown before the run ends, which then have no build behind them. */
const TO_COME = ["Lowest recoil", "Balanced", "Highest ergonomics"];

/** The builds worth a name, each a button that picks it. */
function Picks({
  picks,
  chosen,
  onPick,
}: {
  /** Empty until the run ends. */
  picks: readonly AutoPick[];
  chosen: string | null;
  onPick: (key: string) => void;
}) {
  const tiles = picks.length > 0 ? picks : TO_COME.map((label) => ({ label, point: null }));
  return (
    <div
      role="group"
      aria-label="Builds to start from"
      className="mt-3 grid gap-1.5 @min-[18rem]:grid-cols-3 @min-[28rem]:gap-2"
    >
      {tiles.map(({ label, point }) => {
        const on = point !== null && point.key === chosen;
        // In a narrow panel "ergonomics" is a letter too long for a third of it.
        const [before, after] = label.split("nomics");
        return (
          <button
            key={label}
            type="button"
            disabled={point === null}
            aria-pressed={on}
            onClick={() => point !== null && onPick(point.key)}
            className={cn(
              "min-w-0 rounded-[var(--radius)] border px-2 py-2 text-left only:col-span-full @min-[28rem]:px-3",
              on
                ? "border-[var(--color-primary)] bg-[var(--color-selected)]"
                : "border-[var(--color-border-strong)] enabled:hover:border-[var(--color-primary)]",
              point === null && "text-[var(--color-muted-foreground)]",
              focusRing,
            )}
          >
            <span className="block text-12 font-semibold @min-[28rem]:text-13">
              {before}
              {after !== undefined && <span className="@max-[28rem]:hidden">nomics{after}</span>}
            </span>
            {point === null ? (
              <Skeleton width="80%" height="0.75rem" className="my-0.5 @min-[28rem]:my-[3px]" />
            ) : (
              <>
                <span
                  aria-hidden
                  className="block whitespace-nowrap font-mono text-11 tabular-nums tracking-tight text-[var(--color-foreground-2)] @min-[28rem]:text-12"
                >
                  {oneDecimal(point.ergonomics)} / {oneDecimal(point.recoil)}
                </span>
                <span className="sr-only">{figuresText(point)}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
