import type { AttachablePart } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { PartPicture } from "../bench/part-picture.js";
import { LockBadge } from "../bench/part-tile.js";
import { TileEffect, partEffect } from "../bench/parts-board.js";
import { buyLine } from "../bench/where-to-buy.js";
import { useQuestName } from "../quest-names.js";
import type { PartRow } from "./auto-rows.js";

/** Every part of the chosen build: where it goes, who sells it, and what it does. */
export function AutoParts({
  rows,
  parts,
  locked,
}: {
  rows: readonly PartRow[];
  parts: ReadonlyMap<string, AttachablePart>;
  /** Paths of the locked parts. */
  locked: readonly string[];
}) {
  const questName = useQuestName();
  return (
    <ul className="mt-2 grid gap-x-6 @min-[38rem]:grid-cols-2">
      {rows.map(({ path, itemId, slot, from, availability }) => {
        const part = parts.get(itemId)!;
        return (
          <li
            key={path}
            title={part.name}
            className="grid min-w-0 grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-[var(--color-border)] py-1.5 text-13"
          >
            <span className="relative">
              <PartPicture itemId={itemId} className="h-10 p-[3px]" />
              {locked.includes(path) && (
                <>
                  <LockBadge />
                  <span className="sr-only">Locked</span>
                </>
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate">
                <span className="font-semibold">{part.shortName}</span>{" "}
                <span className="text-[var(--color-muted-foreground)]">{slot}</span>
              </span>{" "}
              <span
                className={cn(
                  "block text-12",
                  from === "yours"
                    ? "text-[var(--color-primary-text)]"
                    : from === "shop" && !availability.available
                      ? "text-[var(--color-worse)]"
                      : "text-[var(--color-muted-foreground)]",
                )}
              >
                {from === "yours"
                  ? "Already on your build"
                  : from === "gun"
                    ? "Comes with the gun"
                    : buyLine(availability, questName)}
              </span>
            </span>
            {/* A part with an effect has colours of its own. */}
            <span className="text-right text-12 text-[var(--color-muted-foreground)]">
              <span aria-hidden>
                <TileEffect part={part} />
              </span>
              <span className="sr-only">{partEffect(part)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
