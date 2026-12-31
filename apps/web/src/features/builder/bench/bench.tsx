import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  itemAvailability,
  planRefit,
  presetAvailability,
  resolveBuild,
  useGunsmith,
  visibleSlots,
  type BuilderMode,
} from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn, focusRing } from "@tarkov/ui";
import { AutoPanel } from "../auto-build/auto-panel.js";
import type { AutoPoint } from "../auto-build/curve.js";
import { useAutoPanel } from "../auto-build/use-auto-panel.js";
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
import { BuyPanel } from "../buy/buy-panel.js";
import { questsFor } from "../quest/quest-check.js";
import { QuestPanel } from "../quest/quest-panel.js";
import { SwapPanel } from "./swap-panel.js";
import { swapQuestion, type PendingSwap } from "./swap-question.js";
import { WarningBar } from "./warning-bar.js";
import {
  benchWarnings,
  lacksBarrel,
  missingBarrel,
  nearestSlot,
  type BenchWarning,
} from "./warnings.js";

export interface BenchProps {
  builder: UseBuilderStateResult;
  bench: BenchParts;
  spec: WeaponSpec;
  mode: BuilderMode;
  /** Open on Auto build rather than on swapping a part. */
  startOnAuto?: boolean;
  /** Compare the build with another one for the same gun. */
  onCompare: (attachments: Readonly<Record<string, string>>) => void;
}

const DATA_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Where the focus goes once a change has rendered. */
type FocusTarget = { readonly to: "panel" } | { readonly to: "card"; readonly path: string };

/** A swap waiting for an answer, and the build it was asked of. */
interface AskedSwap {
  readonly swap: PendingSwap;
  readonly attachments: UseBuilderStateResult["attachments"];
  readonly aside: UseBuilderStateResult["aside"];
}

/**
 * The build on the bench: its picture, stats, problems and parts, with the panel that swaps the
 * selected part. With room for one column only, the parts and the panel take turns: selecting a
 * part opens the panel, and leaving it comes back to that part.
 *
 * Keyed by weapon where it is mounted, so nothing selected on one gun carries to another.
 */
export function Bench({ builder, bench, spec, mode, startOnAuto = false, onCompare }: BenchProps) {
  const questName = useQuestName();
  const narrow = useNarrowLayout();
  const boardId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const [asked, setAsked] = useState<AskedSwap | null>(null);
  const { attachments, gate, resolved, dispatch } = builder;
  const { tree, parts, weapon } = bench;
  // A question is about the build it was asked of. Undo is outside the bench, and may since have
  // taken away its slot, or moved another part into its place in the tray.
  const pending =
    asked !== null && asked.attachments === attachments && asked.aside === builder.aside
      ? asked.swap
      : null;

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [view, setView] = useState<"parts" | "panel">(startOnAuto ? "panel" : "parts");
  const [tab, setTab] = useState<PanelTab>(startOnAuto ? "auto" : "swap");
  const auto = useAutoPanel(builder, bench, tab === "auto" && (!narrow || view === "panel"));
  const [filter, setFilter] = useState<SwapFilter>({ search: "", sort: "recoil", buyable: false });
  const [said, setSaid] = useState("");
  const [focus, setFocus] = useState<FocusTarget | null>(null);

  const slots = useMemo(() => visibleSlots(tree, attachments), [tree, attachments]);
  const { data: gunsmith } = useGunsmith();
  const asks = useMemo(() => questsFor(gunsmith?.quests ?? [], weapon.id), [gunsmith, weapon.id]);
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
    setAsked(null);
    setTab("swap");
    setFilter((f) => ({ ...f, search: "" }));
    if (narrow) setView("panel");
    if (narrow || follow) setFocus({ to: "panel" });
  };
  const backToCard = (path: string) => {
    setAsked(null);
    setView("parts");
    setFocus({ to: "card", path });
  };

  const figuresOf = (build: Readonly<Record<string, string>>): BuildFigures => {
    const on = resolveBuild(tree, build, parts).placed.map((p) => p.part);
    const { price, leftOut } = priceBench(gate, weapon, on, builder.weaponPresets);
    const priced = builder.prices.state === "ready" && price.status === "priced";
    return { spec: specOf(bench, build), priceRUB: priced ? price.totalRUB : null, leftOut };
  };
  const question = pending === null ? null : swapQuestion(pending, builder, bench, figuresOf);

  /** Do a swap: at once when nothing else comes off or it has been confirmed, else ask first. */
  const swap = (next: PendingSwap, confirmed: boolean) => {
    const asks = swapQuestion(next, builder, bench, figuresOf);
    if (asks !== null && !confirmed) {
      setSelectedPath(asks.path);
      setAsked({ swap: next, attachments, aside: builder.aside });
      setTab("swap");
      if (narrow) setView("panel");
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
    setAsked(null);
    setSelectedPath(path);
    setSaid(
      asks === null
        ? `Fitted the ${nameOf(itemId)}.`
        : `Fitted the ${nameOf(itemId)} and set ${asks.aside} ${asks.aside === 1 ? "part" : "parts"} aside.`,
    );
    if (narrow) backToCard(path);
    else setFocus({ to: "panel" });
  };

  const stats = [
    ...benchStats(
      spec,
      builder.defaultSpec,
      lacksBarrel(tree, resolved.attachments, builder.weaponPresets),
    ),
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
      // Its own button has gone, and the focus with it.
      setFocus({ to: "card", path: slot.path });
      return;
    }
    select(action.path, true);
    if (action.buyable) setFilter((f) => ({ ...f, buyable: true }));
  };

  const areas = AREAS.map((area) => {
    const own = slots.filter((s) => areaOf(s.path) === area);
    return { area, own, fitted: own.filter((s) => attachments[s.path] !== undefined).length };
  }).filter((a) => a.own.length > 0);
  const openArea = (area: Area) => {
    const path = areas.find((a) => a.area === area)?.own[0]?.path;
    if (path === undefined) return;
    setAsked(null);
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
        onClear={() => {
          dispatch({ type: "clearAside" });
          setFocus({ to: "card", path: slot.path });
        }}
      />
      <p className="mt-3 text-13 text-[var(--color-bench-ink-2)]">
        A closed lock means Auto build leaves that part alone.
      </p>
    </div>
  );

  const applyAuto = (point: AutoPoint) => {
    dispatch({ type: "replaceAll", attachments: point.attachments });
    auto.setSelected(null);
    setSaid("Your build is now the one you picked. Undo takes it back.");
    setFocus({ to: "panel" });
  };

  const autoPanel = (
    <AutoPanel
      ref={panelRef}
      builder={builder}
      bench={bench}
      spec={spec}
      auto={auto}
      nameOf={nameOf}
      onUse={applyAuto}
      onCompare={(point) => onCompare(point.attachments)}
      onEscape={() => backToCard(slot.path)}
      onActed={() => setFocus({ to: "panel" })}
      works={
        resolved.missingRequired.length === 0 &&
        resolved.conflicts.length === 0 &&
        missingBarrel(tree, resolved.attachments) === null
      }
    />
  );

  const sidePanel = () =>
    tab === "buy" ? (
      <BuyPanel
        ref={panelRef}
        builder={builder}
        bench={bench}
        onEscape={() => backToCard(slot.path)}
      />
    ) : gunsmith === undefined ? null : (
      <QuestPanel
        ref={panelRef}
        asks={asks}
        partTypes={gunsmith.partTypes}
        builder={builder}
        bench={bench}
        spec={spec}
        onEscape={() => backToCard(slot.path)}
      />
    );

  const swapPanel = (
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
        const under = Object.keys(resolved.attachments).filter((p) =>
          p.startsWith(`${slot.path}/`),
        ).length;
        dispatch({ type: "takeOff", path: slot.path });
        setAsked(null);
        setSaid(
          under === 0
            ? `Took off the ${nameOf(itemId)}.`
            : `Took off the ${nameOf(itemId)} and ${under === 1 ? "the part" : `the ${under} parts`} on it.`,
        );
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
              setAsked(null);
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
                  setAsked(null);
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
              <ViewButton on={view === "panel"} onClick={() => setView("panel")}>
                Swap, auto, buy
              </ViewButton>
            </div>
          )}
          {(!narrow || view === "parts") && board}
        </div>
        {(!narrow || view === "panel") && (
          <div className="flex min-w-0 flex-col rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]">
            <PanelTabs
              tabs={asks.length === 0 ? TABS.filter((t) => t.id !== "quest") : TABS}
              tab={tab}
              onTab={(next) => {
                setAsked(null);
                setTab(next);
              }}
            >
              {tab === "swap" ? swapPanel : tab === "auto" ? autoPanel : sidePanel()}
            </PanelTabs>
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

type PanelTab = "swap" | "auto" | "buy" | "quest";

const TABS: readonly { readonly id: PanelTab; readonly label: string }[] = [
  { id: "swap", label: "Swap part" },
  { id: "auto", label: "Auto build" },
  { id: "buy", label: "Buy list" },
  { id: "quest", label: "Quest" },
];

/** The panel's tabs over the one that is open. Arrow keys move between them. */
function PanelTabs({
  tabs,
  tab,
  onTab,
  children,
}: {
  tabs: typeof TABS;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  children: ReactNode;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const move = (by: number) => {
    const at = tabs.findIndex((t) => t.id === tab);
    const next = (at + by + tabs.length) % tabs.length;
    onTab(tabs[next]!.id);
    list.current?.querySelectorAll("button")[next]?.focus();
  };
  return (
    <>
      <div
        ref={list}
        role="tablist"
        aria-label="Change this build"
        className="flex shrink-0 border-b border-[var(--color-border)] px-1.5"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${id}-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls={`${id}-panel`}
            tabIndex={t.id === tab ? 0 : -1}
            onClick={() => onTab(t.id)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              move(e.key === "ArrowRight" ? 1 : -1);
            }}
            className={cn(
              "-mb-px h-12 flex-1 border-b-2 text-sm",
              t.id === tab
                ? "border-[var(--color-primary)] font-semibold"
                : "border-transparent text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]",
              focusRing,
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${tab}`}
        className="flex min-h-0 flex-col"
      >
        {children}
      </div>
    </>
  );
}
