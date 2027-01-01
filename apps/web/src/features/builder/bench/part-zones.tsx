import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@tarkov/ui";
import { TILE_GAP, ZONE_GAP, shareColumns, zoneWidth, zonesOf, type ZoneSlot } from "./zones.js";

/** The board's width beside the panel on a 1440 px screen, until the real one is measured. */
const USUAL_WIDTH = 972;

/**
 * The parts laid out the way they sit on the gun: sights along the top, then barrel, handguard,
 * body and stock from left to right. Where that has no room, the zones are stacked.
 */
export function PartZones<S extends ZoneSlot>({
  slots,
  tile,
  render,
  onKeyDown,
}: {
  slots: readonly S[];
  /** How wide a tile is, in px. Stacked zones fill their width with tiles of about that. */
  tile: number;
  /** One slot, as a list item. */
  render: (slot: S) => ReactNode;
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const width = useWidth(ref) ?? USUAL_WIDTH;
  const zones = zonesOf(slots);
  const row = zones.filter((z) => z.name !== "Sights");
  const columns = shareColumns(
    row.map((z) => z.slots.length),
    width,
    tile,
  );
  const list = (shown: readonly S[]) => (
    <ul
      className="grid gap-y-3"
      style={{
        columnGap: TILE_GAP,
        gridTemplateColumns:
          columns === null
            ? `repeat(auto-fill, minmax(${Math.floor(tile * 0.85)}px, 1fr))`
            : `repeat(auto-fill, ${tile}px)`,
      }}
    >
      {shown.map(render)}
    </ul>
  );
  return (
    // Arrow keys only move between native buttons, which work without them.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      aria-label="All parts"
      onKeyDown={onKeyDown}
      className="grid min-w-0"
      style={{ gap: ZONE_GAP }}
    >
      {zones.length === 0 && (
        <p className="text-sm text-[var(--color-muted-foreground)]">No parts are fitted.</p>
      )}
      {zones
        .filter((z) => z.name === "Sights")
        .map((z) => (
          <ZoneBox key={z.name} name={z.name} slots={z.slots}>
            {list(z.slots)}
          </ZoneBox>
        ))}
      <div className={cn("flex min-w-0", columns === null && "flex-col")} style={{ gap: ZONE_GAP }}>
        {row.map((z, i) => (
          <ZoneBox
            key={z.name}
            name={z.name}
            slots={z.slots}
            {...(columns !== null && {
              flex: `${columns[i]!} 0 ${zoneWidth(columns[i]!, tile)}px`,
            })}
          >
            {list(z.slots)}
          </ZoneBox>
        ))}
      </div>
    </section>
  );
}

function ZoneBox({
  name,
  slots,
  flex,
  children,
}: {
  name: string;
  slots: readonly ZoneSlot[];
  flex?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  const open = slots.filter((s) => !s.fitted).length;
  return (
    <section
      aria-labelledby={headingId}
      style={flex === undefined ? undefined : { flex }}
      className="min-w-0 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-muted)] px-[11px] pb-3 pt-2"
    >
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 id={headingId} className="truncate text-sm font-semibold">
          {name}
        </h2>
        {open > 0 && (
          <span className="shrink-0 text-12 text-[var(--color-muted-foreground)]">{open} open</span>
        )}
      </div>
      {children}
    </section>
  );
}

/** How wide an element is, kept up to date. `null` until it is measured, and where it can't be. */
function useWidth(ref: { readonly current: HTMLElement | null }): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
