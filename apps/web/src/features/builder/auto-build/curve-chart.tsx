import { useRef } from "react";
import { cn, focusRing } from "@tarkov/ui";
import { oneDecimal } from "../figures.js";
import type { AutoPoint } from "./curve.js";
import { axisOf, labelSpots, positionOn, type PickedSpot, type Place } from "./axis.js";

type Figures = Pick<AutoPoint, "ergonomics" | "recoil">;

/** A build's two figures in words: "48 ergo, 70.6 recoil". */
export const figuresText = (p: Figures) =>
  `${oneDecimal(p.ergonomics)} ergo, ${oneDecimal(p.recoil)} recoil`;

const PICKED_AT: Readonly<Record<PickedSpot, string>> = {
  "below-left": "right-2.5 top-3",
  "above-right": "bottom-3 left-2.5",
  above: "-left-[30px] bottom-6",
  "below-right": "left-2.5 top-3",
  "above-left": "bottom-3 right-2.5",
};

/** In a narrow panel every other label of the lower axis has room. */
const everyOther = (i: number) => (i % 2 === 1 ? "@max-[22.5rem]:hidden" : undefined);

/**
 * Ergonomics against vertical recoil: every build found, and yours. Up and to the right is better.
 * Each build is a button; pressing anywhere on the plot takes the one nearest to it, so points
 * that sit close together can still be told apart by touch. The plot keeps its size however many
 * builds are in.
 */
export function CurveChart({
  curve,
  yours,
  selected,
  onSelect,
}: {
  /** Highest ergonomics first. */
  curve: readonly AutoPoint[];
  yours: Figures;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const points = [...curve].reverse();
  const all = [...points, yours];
  const x = axisOf(
    all.map((p) => p.ergonomics),
    7,
  );
  const y = axisOf(
    all.map((p) => p.recoil),
    5,
  );
  const placeOf = (p: Figures): Place => ({
    x: positionOn(x, p.ergonomics),
    y: positionOn(y, p.recoil),
  });
  const style = ({ x: left, y: top }: Place) => ({ left: `${left}%`, top: `${top}%` });
  const mine = placeOf(yours);
  const picked = points.find((p) => p.key === selected);
  const [spot, yourSpot] =
    picked === undefined ? ([null, "below"] as const) : labelSpots(placeOf(picked), mine);

  const nearest = (clientX: number, clientY: number): AutoPoint | undefined => {
    const box = plot.current!.getBoundingClientRect();
    const away = (p: AutoPoint) => {
      const at = placeOf(p);
      return Math.hypot(
        box.left + (at.x / 100) * box.width - clientX,
        box.top + (at.y / 100) * box.height - clientY,
      );
    };
    return [...points].sort((a, b) => away(a) - away(b))[0];
  };

  return (
    <div className="mt-5 text-12 text-[var(--color-muted-foreground)]">
      <div className="grid grid-cols-[2.75rem_1fr] pr-3">
        <div className="relative" aria-hidden>
          {y.ticks.map((t) => (
            <span
              key={t}
              className="absolute right-2.5 -translate-y-1/2 tabular-nums"
              style={{ top: `${positionOn(y, t)}%` }}
            >
              {t}
            </span>
          ))}
        </div>
        {/* A shortcut for the buttons inside it, which the keyboard reaches one by one. */}
        <div
          ref={plot}
          role="presentation"
          className="relative h-[200px] cursor-pointer sm:h-[230px]"
          onClick={(e) => {
            // A click with no place, from the keyboard, belongs to the button it was on.
            if (e.detail === 0) return;
            const point = nearest(e.clientX, e.clientY);
            if (point !== undefined) onSelect(point.key);
          }}
        >
          {x.ticks.map((t, i) => (
            <span
              key={t}
              aria-hidden
              className={cn(
                "absolute inset-y-0 border-l border-[var(--color-divider)]",
                everyOther(i),
              )}
              style={{ left: `${positionOn(x, t)}%` }}
            />
          ))}
          {y.ticks.map((t) => (
            <span
              key={t}
              aria-hidden
              className="absolute inset-x-0 border-t border-[var(--color-divider)]"
              style={{ top: `${positionOn(y, t)}%` }}
            />
          ))}
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            <polyline
              points={points
                .map(placeOf)
                .map((p) => `${p.x},${p.y}`)
                .join(" ")}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="pointer-events-none absolute" style={style(mine)}>
            <span className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-worse)] ring-2 ring-[var(--color-card)]" />
            <span
              className={cn(
                "absolute -translate-x-1/2 whitespace-nowrap text-[var(--color-worse)]",
                yourSpot === "below" ? "top-2" : "bottom-2",
              )}
            >
              Your build
            </span>
          </div>
          <div role="group" aria-label="Every build found, least recoil first">
            {points.map((p) => {
              const on = p.key === selected;
              const at = placeOf(p);
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-label={figuresText(p)}
                  aria-pressed={on}
                  onClick={(e) => {
                    if (e.detail === 0) onSelect(p.key);
                  }}
                  className={cn(
                    "group absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full hover:z-10 focus-visible:z-10",
                    focusRing,
                  )}
                  style={style(at)}
                >
                  <span
                    className={cn(
                      "block rounded-full",
                      on
                        ? "h-4 w-4 bg-[var(--color-foreground)] ring-[3px] ring-[var(--color-primary)]"
                        : "h-2.5 w-2.5 bg-[var(--color-primary)] ring-2 ring-[var(--color-card)]",
                    )}
                  />
                  {!on && (
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute bottom-full whitespace-nowrap rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-background)] px-2 py-1 text-[var(--color-foreground)] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                        at.x > 50 ? "right-0" : "left-0",
                      )}
                    >
                      {figuresText(p)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {picked !== undefined && spot !== null && (
            <div
              aria-hidden
              className="pointer-events-none absolute"
              style={style(placeOf(picked))}
            >
              <span
                className={cn(
                  "absolute whitespace-nowrap font-semibold text-[var(--color-foreground)]",
                  PICKED_AT[spot],
                )}
              >
                {figuresText(picked)}
              </span>
            </div>
          )}
        </div>
        <div className="relative col-start-2 mt-1.5 h-5" aria-hidden>
          {x.ticks.map((t, i) => (
            <span
              key={t}
              className={cn("absolute -translate-x-1/2 tabular-nums", everyOther(i))}
              style={{ left: `${positionOn(x, t)}%` }}
            >
              {t}
            </span>
          ))}
        </div>
        <p className="col-start-2 flex justify-between gap-3 @max-[22.5rem]:justify-end">
          <span className="@max-[22.5rem]:hidden">Less recoil at the top</span>
          <span className="@max-[22.5rem]:hidden">More ergonomics to the right</span>
          <span className="@min-[22.5rem]:hidden">Ergonomics, more is better</span>
        </p>
      </div>
    </div>
  );
}
