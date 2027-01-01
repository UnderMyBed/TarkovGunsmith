import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { itemAvailability, planRefit, resolveBuild, useGunsmith, visibleSlots } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn, focusRing } from "@tarkov/ui";
import { dataDate } from "../../nav/data-date.js";
import { AutoPanel } from "../auto-build/auto-panel.js";
import type { AutoPoint } from "../auto-build/curve.js";
import { useAutoOptions } from "../auto-build/use-auto-options.js";
import { PricesLine } from "../prices-line.js";
import { useQuestName } from "../quest-names.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { useNarrowLayout } from "../use-narrow-layout.js";
import { slotTitles } from "./areas.js";
import { AsideTray } from "./aside-tray.js";
import { priceBench } from "./bench-price.js";
import { benchStats, priceStat } from "./bench-stats.js";
import { BuildStrip, PictureNote } from "./build-strip.js";
import { PartsBoard, cardId } from "./parts-board.js";
import { closestPicture } from "./picture.js";
import { MoreStats } from "./stat-row.js";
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
  /** Compare the build with another one for the same gun, called `name`. */
  onCompare: (attachments: Readonly<Record<string, string>>, name: string) => void;
  /** Open these parts as a new build called `name`. `false` when the browser won't store it. */
  onNewBuild: (attachments: Readonly<Record<string, string>>, name: string) => boolean;
}

/** Where the focus goes once a change has rendered. */
type FocusTarget = { readonly to: "panel" } | { readonly to: "card"; readonly path: string };

/** A swap waiting for an answer, and the build it was asked of. */
interface AskedSwap {
  readonly swap: PendingSwap;
  readonly attachments: UseBuilderStateResult["attachments"];
  readonly aside: UseBuilderStateResult["aside"];
}

/**
 * The build on the bench: its stats, problems and parts, with the panel that swaps the
 * selected part. With room for one column only, the parts and the panel take turns: selecting a
 * part opens the panel, and leaving it comes back to that part.
 */
export function Bench({ builder, bench, spec, onCompare, onNewBuild }: BenchProps) {
  const questName = useQuestName();
  const narrow = useNarrowLayout();
  const boardId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const [asked, setAsked] = useState<AskedSwap | null>(null);
  const { attachments, gate, resolved, dispatch } = builder;
  const { tree, parts, weapon } = bench;
  // A question is about the build it was asked of. Undo and the preset menu are outside the bench,
  // and may since have taken away its slot, or moved another part into its place in the tray. It
  // is dropped then, not hidden: undoing the change would otherwise ask it again.
  const stale =
    asked !== null && (asked.attachments !== attachments || asked.aside !== builder.aside);
  if (stale) setAsked(null);
  const pending = stale ? null : (asked?.swap ?? null);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [view, setView] = useState<"parts" | "panel">("parts");
  const [tab, setTab] = useState<PanelTab>("swap");
  const [quest, setQuest] = useState<string | null>(null);
  const auto = useAutoOptions(builder, bench, tab === "auto" && (!narrow || view === "panel"));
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
    // Scrolled to a frame later: a board that has just come back lays itself out to its real width
    // only after this runs.
    const frame = requestAnimationFrame(() =>
      target?.scrollIntoView?.({ block: focus.to === "panel" ? "start" : "center" }),
    );
    return () => cancelAnimationFrame(frame);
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

  const clashes = new Map(
    resolved.conflicts.flatMap(({ a, b }) => [
      [a.path, nameOf(b.itemId)] as const,
      [b.path, nameOf(a.itemId)] as const,
    ]),
  );

  const picture = closestPicture(weapon, builder.weaponPresets, resolved.attachments);

  const board = (
    <div className="@container grid min-w-0 content-start gap-2.5">
      <p className="px-0.5 text-12 text-[var(--color-muted-foreground)]">
        Each part&apos;s effect: ergonomics, then recoil. Higher ergonomics and lower recoil are
        better.
      </p>
      <PartsBoard
        id={boardId}
        slots={slots}
        titles={titles}
        attachments={attachments}
        parts={parts}
        selected={slot.path}
        locked={builder.locked}
        cannotBuy={pricesIn?.leftOut ?? []}
        availabilityOf={availabilityOf}
        clashOf={(path) => clashes.get(path) ?? null}
        onSelect={select}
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
      <div className="grid px-0.5">
        <PictureNote picture={picture} parts={builder.attachedCount} whose="your" />
        <MoreStats spec={spec} magazine={builder.magazine} />
      </div>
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
      onCompare={(point, name) => onCompare(point.attachments, name)}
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
        chosen={quest}
        onChoose={setQuest}
        partTypes={gunsmith.partTypes}
        builder={builder}
        bench={bench}
        spec={spec}
        onNewBuild={onNewBuild}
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
      locked={builder.locked.includes(slot.path)}
      onToggleLock={() => dispatch({ type: "toggleLock", path: slot.path })}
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
      <BuildStrip weapon={weapon} picture={picture} stats={stats} />
      <WarningBar warnings={warnings} onAct={act} />
      {narrow && (
        <div role="group" aria-label="View" className="flex gap-2">
          <ViewButton on={view === "parts"} onClick={() => backToCard(slot.path)}>
            All parts
          </ViewButton>
          <ViewButton on={view === "panel"} onClick={() => setView("panel")}>
            Swap, auto, buy
          </ViewButton>
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_388px]">
        {(!narrow || view === "parts") && board}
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
            Data as of <time dateTime={builder.dataAsOf}>{dataDate(builder.dataAsOf)}</time>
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
