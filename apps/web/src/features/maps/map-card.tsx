import type { RefObject } from "react";
import { cn, focusRing } from "@tarkov/ui";
import { plural } from "../text/words.js";
import { MapStepRow } from "./map-step.js";
import type { MapBoardState } from "./use-map-board.js";
import { OVER_MAP } from "./use-map-gestures.js";

/** What the chosen thing is: over a corner of the map, or under it on a phone. */
export function MapCard({
  board,
  ref,
}: {
  board: MapBoardState;
  ref: RefObject<HTMLDivElement | null>;
}) {
  const { card, isPhone } = board;
  if (card === null) return null;
  return (
    <div
      ref={ref}
      {...OVER_MAP}
      role="group"
      aria-label="Chosen on the map"
      className={cn(
        "flex cursor-default items-start overflow-auto overscroll-contain border-[var(--color-primary)] bg-[var(--color-card)]",
        isPhone
          ? "max-h-[150px] border-t pl-4 pr-1"
          : "absolute bottom-2.5 left-2.5 z-[13] max-h-[60%] w-[440px] max-w-[calc(100%-20px)] rounded-[var(--radius-panel)] border py-1 pl-3.5 pr-1 shadow-[0_6px_24px_rgb(0_0_0/0.5)]",
      )}
    >
      <div role="status" className="min-w-0 flex-1">
        {card.lines.map(({ title, text }) => (
          <div key={title} className="pb-2.5 pt-[9px]">
            <b className="font-semibold">{title}</b>
            <p className="text-13 text-[var(--color-foreground-2)]">{text}</p>
          </div>
        ))}
        {card.steps.length > 1 && (
          <p className="sr-only">{plural(card.steps.length, "step")} here</p>
        )}
        {card.steps.map((step, i) => (
          <div key={step.key} className={cn(i > 0 && "border-t border-[var(--color-border)]")}>
            <MapStepRow board={board} step={step} isInCard showsQuest />
          </div>
        ))}
      </div>
      <button
        type="button"
        aria-label="Close"
        onClick={board.close}
        className={cn(
          "sticky top-0 size-11 shrink-0 rounded-[var(--radius)] text-xl text-[var(--color-foreground-2)] hover:text-[var(--color-foreground)]",
          focusRing,
        )}
      >
        ×
      </button>
    </div>
  );
}
