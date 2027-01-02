import { cn } from "@tarkov/ui";
import { TickBox } from "../lists/count.js";
import { isPlacePicked, type CardStep } from "./selection.js";
import { stepText } from "./step-text.js";
import type { MapBoardState } from "./use-map-board.js";

/** One step, to find on the map and to tick off. One that is counted is counted on Quests. */
export function MapStepRow({
  board,
  step,
  isInCard = false,
  showsQuest = false,
}: {
  board: MapBoardState;
  step: CardStep;
  isInCard?: boolean;
  /** For where the list around it doesn't say whose step it is. */
  showsQuest?: boolean;
}) {
  const { selection } = board;
  const { isDone, places, quest } = step;
  const { title, badge, choice, notes } = stepText(
    board.book,
    board.map.slug,
    board.map.drawing,
    step,
    step.floor,
  );
  const isOn =
    !isInCard &&
    ((selection?.kind === "step" && selection.key === step.key) ||
      places.some((place) => isPlacePicked(selection, place)));
  const about = `${quest.name}: ${title}`;
  const content = (
    <>
      {badge !== "" && (
        <span
          className={cn(
            "flex h-[26px] min-w-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-full text-13 font-bold",
            places.length > 1 && !isDone && "px-[7px]",
            isDone
              ? "bg-[var(--color-border)] text-[var(--color-muted-foreground)]"
              : "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]",
          )}
        >
          {badge}
        </span>
      )}{" "}
      <span className={cn("min-w-0", isDone && "text-[var(--color-muted-foreground)]")}>
        {showsQuest && (
          <small className="block text-[12.5px] text-[var(--color-foreground-2)]">
            {quest.name}
          </small>
        )}{" "}
        <span
          className={cn(
            isDone
              ? "line-through decoration-[var(--color-tile-2)]"
              : "group-hover:text-[var(--color-primary-text)]",
          )}
        >
          {title}
        </span>
        {[choice, notes].filter(Boolean).map((text) => (
          <small key={text} className="block text-[12.5px] text-[var(--color-muted-foreground)]">
            {text}
          </small>
        ))}
      </span>
    </>
  );
  const line = "flex min-h-12 min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left leading-[1.35]";
  return (
    <div
      className={cn(
        "flex items-center pr-1.5",
        isInCard ? "pl-0" : "pl-4",
        isOn && "bg-[var(--color-selected)]",
      )}
    >
      {places.length > 0 && !isDone && !isInCard ? (
        <button
          type="button"
          aria-label={`Show on the map: ${about}`}
          aria-pressed={isOn}
          onClick={() => board.pick({ kind: "step", key: step.key })}
          className={cn(
            line,
            "group rounded-[var(--radius)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
          )}
        >
          {content}
        </button>
      ) : (
        <div className={line}>{content}</div>
      )}
      {step.step.count === 1 && (
        <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
          <input
            type="checkbox"
            aria-label={`Done: ${about}`}
            checked={isDone}
            onChange={() => board.tick(step)}
            className="peer sr-only"
          />
          <TickBox />
        </label>
      )}
    </div>
  );
}
