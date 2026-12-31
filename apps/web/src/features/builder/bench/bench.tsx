import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  itemAvailability,
  planRefit,
  presetAvailability,
  resolveBuild,
  visibleSlots,
  type BuilderMode,
} from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn } from "@tarkov/ui";
import { PresetSelect } from "../preset-select.js";
import { PricesLine } from "../prices-line.js";
import { useQuestName } from "../quest-names.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { useNarrowLayout } from "../use-narrow-layout.js";
import { AREAS, areaOf, slotTitles, type Area } from "./areas.js";
import { AsideTray } from "./aside-tray.js";
import { priceBench } from "./bench-price.js";
import { benchStats, priceStat } from "./bench-stats.js";
import { BuildPicture } from "./build-picture.js";
import { PartsBoard, cardId } from "./parts-board.js";
import { closestPicture } from "./picture.js";
import { MoreStats, StatRow } from "./stat-row.js";
import { SwapDialog, type BuildFigures } from "./swap-dialog.js";
import { specOf, type BenchParts, type SwapFilter } from "./swap-options.js";
import { SwapPanel } from "./swap-panel.js";
import { swapQuestion, type PendingSwap } from "./swap-question.js";
import { WarningBar } from "./warning-bar.js";
import { benchWarnings, missingBarrel, nearestSlot, type BenchWarning } from "./warnings.js";

export interface BenchProps {
  builder: UseBuilderStateResult;
  bench: BenchParts;
  spec: WeaponSpec;
  mode: BuilderMode;
}

const DATA_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Where the focus goes once a change has rendered. */
type FocusTarget = { readonly to: "panel" } | { readonly to: "card"; readonly path: string };

/**
 * The build on the bench: its picture, stats, problems and parts, with the panel that swaps the
 * selected part. With room for one column only, the parts and the panel take turns: selecting a
 * part opens the panel, and leaving it comes back to that part.
 *
 * Keyed by weapon where it is mounted, so nothing selected on one gun carries to another.
 */
export function Bench({ builder, bench, spec, mode }: BenchProps) {
  const questName = useQuestName();
  const narrow = useNarrowLayout();
  const boardId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const { attachments, gate, resolved, dispatch } = builder;
  const { tree, parts, weapon } = bench;

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [view, setView] = useState<"parts" | "swap">("parts");
  const [filter, setFilter] = useState<SwapFilter>({ search: "", sort: "recoil", buyable: false });
  const [pending, setPending] = useState<PendingSwap | null>(null);
  const [said, setSaid] = useState("");
  const [focus, setFocus] = useState<FocusTarget | null>(null);

  const slots = useMemo(() => visibleSlots(tree, attachments), [tree, attachments]);
  const titles = useMemo(() => slotTitles(slots), [slots]);
  const slot = nearestSlot(tree, attachments, selectedPath);
  const nameOf = useCallback(
    (id: string) => (id === weapon.id ? weapon.shortName : (parts.get(id)?.shortName ?? id)),
    [weapon, parts],
  );
  const availabilityOf = useCallback(
    (id: string) =>
      builder.availabilityById.get(id) ?? itemAvailability(parts.get(id) ?? weapon, gate),
    [builder.availabilityById, parts, weapon, gate],
  );

  // Runs after the change that asked for it has rendered, so the card or panel is there. Each ask
  // is a new object, so asking for the same place twice focuses it twice.
  useEffect(() => {
    if (focus === null) return;
    const target =
      focus.to === "panel"
        ? panelRef.current
        : document.getElementById(cardId(boardId, focus.path));
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: focus.to === "panel" ? "start" : "center" });
  }, [focus, boardId]);

  if (slot === null || resolved === null) {
    return <p className="p-4 text-sm">Nothing can be fitted to this gun.</p>;
  }

  const select = (path: string, follow: boolean) => {
    setSelectedPath(path);
    setPending(null);
    setFilter((f) => ({ ...f, search: "", buyable: false }));
    if (narrow) setView("swap");
    if (narrow || follow) setFocus({ to: "panel" });
  };
  const backToCard = (path: string) => {
    setPending(null);
    setView("parts");
    setFocus({ to: "card", path });
  };

  const figuresOf = (build: Readonly<Record<string, string>>): BuildFigures => {
    const on = resolveBuild(tree, build, parts).placed.map((p) => p.part);
    const { price } = priceBench(gate, weapon, on, builder.weaponPresets);
    const priced = builder.prices.state === "ready" && price.status === "priced";
    return { spec: specOf(bench, build), priceRUB: priced ? price.totalRUB : null };
  };
  const question = pending === null ? null : swapQuestion(pending, builder, bench, figuresOf);

  /** Do a swap: at once when nothing else comes off or it has been confirmed, else ask first. */
  const swap = (next: PendingSwap, confirmed: boolean) => {
    const asks = swapQuestion(next, builder, bench, figuresOf);
    if (asks !== null && !confirmed) {
      setSelectedPath(asks.path);
      setPending(next);
      if (narrow) setView("swap");
      return;
    }
    let path: string;
    let itemId: string;
    if (next.type === "fit") {
      ({ path, itemId } = next);
    } else {
      const part = builder.aside[next.index]!;
      const plan = planRefit(builder, part, bench);
      if (!plan.ok) return;
      ({ path } = plan);
      ({ itemId } = part);
    }
    dispatch(next);
    setPending(null);
    setSelectedPath(path);
    setSaid(
      asks === null
        ? `Fitted the ${nameOf(itemId)}.`
        : `Fitted the ${nameOf(itemId)} and set ${asks.aside} parts aside.`,
    );
    if (narrow) backToCard(path);
    else setFocus({ to: "panel" });
  };

  const barrel = missingBarrel(tree, resolved.attachments);
  const stats = [
    ...benchStats(spec, builder.defaultSpec, barrel !== null),
    priceStat(builder.benchPrice, builder.prices, builder.attachedCount, nameOf),
  ];
  const pricesIn = builder.prices.state === "ready" ? builder.benchPrice : null;
  const warnings = benchWarnings({
    weapon,
    tree,
    resolved,
    orphaned: builder.orphaned,
    bench: pricesIn,
    gate,
    availabilityOf,
    nameOf,
    partName: (id) => parts.get(id)?.shortName,
    questName,
  });
  const act = (action: NonNullable<BenchWarning["action"]>) => {
    if (action.type === "dismissOrphaned") {
      dispatch({ type: "dismissOrphaned" });
      return;
    }
    select(action.path, true);
    setFilter({ search: "", sort: filter.sort, buyable: action.buyable });
  };

  const areas = AREAS.map((area) => {
    const own = slots.filter((s) => areaOf(s.path) === area);
    return { area, own, fitted: own.filter((s) => attachments[s.path] !== undefined).length };
  }).filter((a) => a.own.length > 0);
  const openArea = (area: Area) => {
    const path = areas.find((a) => a.area === area)?.own[0]?.path;
    if (path === undefined) return;
    setPending(null);
    setSelectedPath(path);
    setView("parts");
    setFocus({ to: "card", path });
  };

  const clashes = new Map(
    resolved.conflicts.flatMap(({ a, b }) => [
      [a.path, nameOf(b.itemId)] as const,
      [b.path, nameOf(a.itemId)] as const,
    ]),
  );

  const board = (
    <div className="px-4 pb-4 pt-3.5">
      <PartsBoard
        id={boardId}
        slots={slots}
        titles={titles}
        attachments={attachments}
        parts={parts}
        baseRecoil={weapon.properties.recoilVertical}
        selected={slot.path}
        locked={builder.locked}
        cannotBuy={pricesIn?.leftOut ?? []}
        availabilityOf={availabilityOf}
        clashOf={(path) => clashes.get(path) ?? null}
        onSelect={select}
        onToggleLock={(path) => dispatch({ type: "toggleLock", path })}
      />
      <AsideTray
        aside={builder.aside}
        attachments={attachments}
        planOf={(part) => planRefit(builder, part, bench)}
        nameOf={nameOf}
        onRefit={(index) => swap({ type: "refit", index }, false)}
        onClear={() => dispatch({ type: "clearAside" })}
      />
      <p className="mt-3 text-13 text-[var(--color-bench-ink-2)]">
        A closed lock means Auto build leaves that part alone.
      </p>
    </div>
  );

  const panel = (
    <SwapPanel
      ref={panelRef}
      bench={bench}
      attachments={attachments}
      slot={slot}
      name={titles.get(slot.path) ?? slot.name}
      availabilityOf={availabilityOf}
      fittedPaid={
        pricesIn?.price.status === "priced" &&
        !pricesIn.leftOut.includes(attachments[slot.path] ?? "")
      }
      filter={filter}
      onFilter={(next) => setFilter((f) => ({ ...f, ...next }))}
      onFit={(itemId) => swap({ type: "fit", path: slot.path, itemId }, false)}
      onTakeOff={() => {
        const itemId = attachments[slot.path]!;
        dispatch({ type: "takeOff", path: slot.path });
        setPending(null);
        setSaid(`Took off the ${nameOf(itemId)}.`);
        setFocus({ to: "panel" });
      }}
      onEscape={() => backToCard(slot.path)}
      question={
        question !== null &&
        pending !== null && (
          <SwapDialog
            key={`${question.path}:${question.itemId}`}
            question={question}
            nameOf={nameOf}
            onConfirm={() => swap(pending, true)}
            onCancel={() => {
              setPending(null);
              setFocus({ to: "panel" });
            }}
          />
        )
      }
    />
  );

  return (
    <>
      <p role="status" className="sr-only">
        {said}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="@container min-w-0 overflow-clip rounded-[var(--radius-panel)] bg-[var(--color-bench)]">
          <BuildPicture
            weapon={weapon}
            picture={closestPicture(weapon, builder.weaponPresets, resolved.attachments)}
            parts={builder.attachedCount}
            areas={areas}
            current={areaOf(slot.path)}
            onArea={openArea}
          />
          <StatRow stats={stats} />
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-[var(--color-border)] bg-[var(--color-muted)] px-4 py-1.5">
            <div className="min-w-0 flex-[1_1_16rem]">
              <MoreStats spec={spec} magazine={builder.magazine} />
            </div>
            <div className="min-w-0 max-w-full flex-[0_1_20rem]">
              <PresetSelect
                presets={builder.weaponPresets}
                tree={tree}
                known={parts}
                attachments={attachments}
                getAvailability={(id) => {
                  const preset = builder.weaponPresets.find((p) => p.id === id);
                  return preset ? presetAvailability(preset, gate) : null;
                }}
                mode={mode}
                onApply={(next) => {
                  setPending(null);
                  builder.applyPreset(next);
                }}
              />
            </div>
          </div>
          <WarningBar warnings={warnings} onAct={act} />
          {narrow && (
            <div
              role="group"
              aria-label="View"
              className="flex gap-2 bg-[var(--color-muted)] px-4 py-3"
            >
              <ViewButton on={view === "parts"} onClick={() => backToCard(slot.path)}>
                All parts
              </ViewButton>
              <ViewButton on={view === "swap"} onClick={() => setView("swap")}>
                Swap part
              </ViewButton>
            </div>
          )}
          {(!narrow || view === "parts") && board}
        </div>
        {(!narrow || view === "swap") && (
          <div className="flex min-w-0 flex-col rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]">
            {panel}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {builder.dataAsOf !== null && (
          <p className="text-11 text-[var(--color-muted-foreground)]">
            Data as of{" "}
            <time dateTime={builder.dataAsOf}>{DATA_DATE.format(new Date(builder.dataAsOf))}</time>
          </p>
        )}
        <PricesLine prices={builder.prices} />
      </div>
    </>
  );
}

function ViewButton({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="secondary"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-11 flex-1",
        on
          ? "border-[var(--color-primary)] bg-[var(--color-selected)]"
          : "bg-[var(--color-background)]",
      )}
    >
      {children}
    </Button>
  );
}
