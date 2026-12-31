import { useRef } from "react";
import { cn, focusRing } from "@tarkov/ui";
import { oneDecimal } from "../figures.js";
import type { AutoPoint } from "./curve.js";
import { axisOf, positionOn } from "./axis.js";

/**
 * Ergonomics against vertical recoil: every build the curve holds, and yours. Up and to the left
 * is better. Each build is a button; pressing anywhere on the plot takes the one nearest to it, so
 * points that sit close together can still be told apart by touch.
 */
export function CurveChart({
  curve,
  yours,
  selected,
  onSelect,
}: {
  curve: readonly AutoPoint[];
  yours: Pick<AutoPoint, "ergonomics" | "recoil">;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const all = [...curve, yours];
  const x = axisOf(all.map((p) => p.recoil));
  const y = axisOf(all.map((p) => p.ergonomics));
  const left = (p: Pick<AutoPoint, "recoil">) => positionOn(x, p.recoil);
  const top = (p: Pick<AutoPoint, "ergonomics">) => 100 - positionOn(y, p.ergonomics);

  const nearest = (clientX: number, clientY: number): AutoPoint | undefined => {
    const box = plot.current!.getBoundingClientRect();
    const away = (p: AutoPoint) =>
      Math.hypot(
        box.left + (left(p) / 100) * box.width - clientX,
        box.top + (top(p) / 100) * box.height - clientY,
      );
    return [...curve].sort((a, b) => away(a) - away(b))[0];
  };

  return (
    <div className="text-13 text-[var(--color-muted-foreground)]">
      <p>Ergonomics</p>
      <div className="mt-1.5 grid grid-cols-[auto_1fr]">
        <div className="relative w-10" aria-hidden>
          {y.ticks.map((t) => (
            <span
              key={t}
              className="absolute right-3 -translate-y-1/2 tabular-nums"
              style={{ top: `${100 - positionOn(y, t)}%` }}
            >
              {t}
            </span>
          ))}
        </div>
        {/* A shortcut for the buttons inside it, which the keyboard reaches one by one. */}
        <div
          ref={plot}
          role="presentation"
          className="relative h-60 cursor-pointer border-b border-l border-[var(--color-border-strong)]"
          onClick={(e) => {
            // A click with no place, from the keyboard, belongs to the button it was on.
            if (e.detail === 0) return;
            const point = nearest(e.clientX, e.clientY);
            if (point !== undefined) onSelect(point.key);
          }}
        >
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            <polyline
              points={curve.map((p) => `${left(p)},${top(p)}`).join(" ")}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div role="group" aria-label="Best builds, highest ergonomics first">
            {curve.map((p) => {
              const on = p.key === selected;
              const text = `${oneDecimal(p.ergonomics)} ergo, ${oneDecimal(p.recoil)} recoil`;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-label={text}
                  aria-pressed={on}
                  onClick={(e) => {
                    if (e.detail === 0) onSelect(p.key);
                  }}
                  className={cn(
                    "group absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full hover:z-10 focus-visible:z-10",
                    focusRing,
                  )}
                  style={{ left: `${left(p)}%`, top: `${top(p)}%` }}
                >
                  <span
                    className={cn(
                      "block rounded-full bg-[var(--color-primary)] ring-2",
                      on
                        ? "h-4 w-4 ring-[var(--color-foreground)]"
                        : "h-3 w-3 ring-[var(--color-card)]",
                    )}
                  />
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute bottom-full whitespace-nowrap rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-background)] px-2 py-1 text-12 text-[var(--color-foreground)] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                      left(p) > 60 ? "right-0" : "left-0",
                    )}
                  >
                    {text}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            className="pointer-events-none absolute"
            style={{ left: `${left(yours)}%`, top: `${top(yours)}%` }}
          >
            <span className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-worse)] ring-2 ring-[var(--color-card)]" />
            <span
              className={cn(
                "absolute top-2 whitespace-nowrap text-[var(--color-worse)]",
                left(yours) > 70 ? "right-1" : "left-3",
              )}
            >
              Your build
            </span>
          </div>
        </div>
        <div className="relative col-start-2 mt-1.5 h-5" aria-hidden>
          {x.ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${positionOn(x, t)}%` }}
            >
              {t}
            </span>
          ))}
        </div>
      </div>
      <p className="text-right">Vertical recoil, lower is better</p>
    </div>
  );
}
