import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { MapDrawing } from "@tarkov/data";
import { Card, cn, focusRing } from "@tarkov/ui";
import type { Layer } from "./kept.js";
import { MapCard } from "./map-card.js";
import { MapFrame } from "./map-frame.js";
import { MarkShape } from "./mark-shape.js";
import { useBigMap } from "./use-big-map.js";
import type { MapBoardState } from "./use-map-board.js";

/** Tells the lists how high the map over them is: `--map-height` on what is around both. */
function useHeightForRows(section: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const element = section.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      element.parentElement?.style.setProperty("--map-height", `${element.offsetHeight}px`);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [section]);
}

/** The map with what to show on it, and what the marks mean. It can take over the screen. */
export function MapPanel({ board, drawing }: { board: MapBoardState; drawing: MapDrawing }) {
  const { isBig, isPhone, layers } = board;
  const { card } = board.camera;
  const section = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useBigMap(isBig, section, toggle);
  useHeightForRows(section);
  return (
    <Card
      ref={section}
      role={isBig ? "dialog" : "region"}
      aria-modal={isBig || undefined}
      aria-label={isBig ? `Map of ${board.map.name}` : "Map"}
      className={cn(
        "overflow-clip",
        isBig
          ? "fixed inset-0 z-50 flex flex-col rounded-none border-0"
          : // A screen too low for the map and some of the list lets the map scroll away.
            "[@media(min-height:40rem)]:sticky [@media(min-height:40rem)]:top-3 [@media(min-height:40rem)]:max-[62.5rem]:top-0 [@media(min-height:40rem)]:max-[62.5rem]:z-[5] max-[43.8125rem]:-mx-4 max-[43.8125rem]:rounded-none max-[43.8125rem]:border-x-0",
      )}
    >
      <Layers board={board} />
      <MapFrame board={board} drawing={drawing} toggle={toggle} />
      {isPhone && <MapCard board={board} ref={card} />}
      {layers.exits && <Legend />}
    </Card>
  );
}

const DOT = "size-3 shrink-0";
const DOTS: Readonly<Record<Layer, string>> = {
  quests: "rounded-full bg-[var(--color-primary)]",
  exits: "rounded-[3px] bg-[var(--color-better)]",
  bosses: "bg-[var(--color-worse)] [clip-path:polygon(50%_0,100%_100%,0_100%)]",
  locks: "rotate-45 scale-[0.8] rounded-[2px] bg-[var(--color-door)]",
  stashes: "size-2 rounded-full bg-[var(--color-foreground-2)]",
};

function Layers({ board }: { board: MapBoardState }) {
  const { things, layers } = board;
  const all: readonly { layer: Layer; label: string; count: number; showsCount?: boolean }[] = [
    { layer: "quests", label: "Your quests", count: things.plan.places.length },
    { layer: "exits", label: "Ways out", count: things.exits.length + things.transits.length },
    {
      layer: "bosses",
      label: "Bosses",
      count: things.bosses.filter(({ places }) => places.length > 0).length,
    },
    {
      layer: "locks",
      label: "Locked doors",
      count: things.locks.reduce((sum, { spots }) => sum + spots.length, 0),
      showsCount: true,
    },
    { layer: "stashes", label: "Hidden stashes", count: things.stashes.length, showsCount: true },
  ];
  return (
    <div
      role="group"
      aria-label="Show on the map"
      data-x-scroll=""
      className="flex shrink-0 flex-wrap gap-2 border-b border-[var(--color-border)] px-3 py-2.5 max-[43.8125rem]:flex-nowrap max-[43.8125rem]:overflow-x-auto max-[43.8125rem]:px-4 max-[43.8125rem]:py-2 max-[43.8125rem]:[scrollbar-width:none]"
    >
      {all
        .filter(({ count }) => count > 0)
        .map(({ layer, label, count, showsCount }) => (
          <button
            key={layer}
            type="button"
            aria-pressed={layers[layer]}
            onClick={() => board.toggleLayer(layer)}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border px-3 text-sm",
              layers[layer]
                ? "border-[var(--color-faint)] bg-[var(--color-divider)]"
                : "border-[var(--color-border-strong)] text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]",
              focusRing,
            )}
          >
            <span aria-hidden className={cn(DOT, DOTS[layer], !layers[layer] && "opacity-45")} />
            {label}
            {showsCount && (
              <span className="font-mono text-12 text-[var(--color-muted-foreground)]">
                {count}
              </span>
            )}
          </button>
        ))}
    </div>
  );
}

const Meaning = ({ shape, children }: { shape: ReactNode; children: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span aria-hidden className="-mx-0.5 flex scale-75">
      {shape}
    </span>
    {children}
  </span>
);

const Legend = () => (
  <div className="flex shrink-0 flex-wrap gap-x-4 gap-y-0.5 border-t border-[var(--color-border)] px-3.5 py-2 text-[12.5px] text-[var(--color-muted-foreground)] max-[43.8125rem]:px-4 max-[43.8125rem]:py-1.5">
    <Meaning shape={<MarkShape kind="exit" />}>Way out</Meaning>
    <Meaning shape={<MarkShape kind="exit" isMarked />}>Needs something</Meaning>
    <Meaning shape={<MarkShape kind="transit" />}>To another map</Meaning>
    <span className="max-[43.8125rem]:hidden">Not every danger or condition is known.</span>
  </div>
);
