import { cn } from "@tarkov/ui";
import { percentText } from "./ammo-text.js";

/** The longest chart; a round that needs more is told in words. */
export const MAX_BARS = 12;
const BAR_PX = 88;
const SURE = 0.95;

/** The chance the target is dead after each hit, marking the one it more likely is. */
export function KillChart({
  curve,
  hits,
  unit,
}: {
  curve: readonly number[];
  hits: number;
  unit: string;
}) {
  const sure = curve.findIndex((chance) => chance >= SURE);
  const length = Math.min(Math.max(sure < 0 ? curve.length : sure + 1, hits), MAX_BARS);
  const bars = curve.slice(0, length);
  const spoken = bars.map((chance, i) => `${i + 1}, ${percentText(chance)}%`).join("; ");
  const column = "max-w-16 flex-1";
  return (
    <div
      role="img"
      aria-label={`Chance of a kill after each ${unit}: ${spoken}`}
      className="mt-2.5 font-mono text-11 text-[var(--color-muted-foreground)]"
    >
      <div className="flex h-28 items-end gap-[3px] border-b border-[var(--color-border-strong)]">
        {bars.map((chance, i) => {
          const isKill = i + 1 === hits;
          const hasLabel = length <= 9 || isKill || i === length - 1;
          return (
            <div
              key={i}
              className={cn(
                "flex h-full flex-col justify-end text-center",
                column,
                isKill && "font-semibold text-[var(--color-foreground)]",
              )}
            >
              {hasLabel && percentText(chance) + (length <= 6 ? "%" : "")}
              <span
                style={{ height: Math.max(chance * BAR_PX, 1) }}
                className={cn(
                  "block rounded-t-[var(--radius)]",
                  isKill ? "bg-[var(--color-better)]" : "bg-[var(--color-chance-bar)]",
                )}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-[3px] flex gap-[3px] text-center">
        {bars.map((_, i) => (
          <span
            key={i}
            className={cn(column, i + 1 === hits && "font-semibold text-[var(--color-foreground)]")}
          >
            {i + 1}
          </span>
        ))}
      </div>
    </div>
  );
}
