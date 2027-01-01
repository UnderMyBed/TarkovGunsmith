import type { ReactNode } from "react";
import type { Quest } from "@tarkov/data";
import { Button, cn } from "@tarkov/ui";
import { TraderPicture } from "../profile/trader-picture.js";
import type { QuestRow } from "./row.js";
import { onSinglePress } from "./single-press.js";
import { QUEST_ROW, questRowId } from "./use-list-focus.js";

/** The trader's face and the text, then a column for the maps and one for how far along it is. */
function columns({ maps, side }: QuestRow): string {
  if (maps !== "" && side !== "") {
    return "grid-cols-[36px_minmax(0,1fr)_120px_84px] max-[80.0625rem]:grid-cols-[36px_minmax(0,1fr)_90px_70px] max-[43.8125rem]:grid-cols-[36px_minmax(0,1fr)_auto]";
  }
  if (maps !== "") {
    return "grid-cols-[36px_minmax(0,1fr)_120px] max-[43.8125rem]:grid-cols-[36px_minmax(0,1fr)_auto]";
  }
  if (side !== "") {
    return "grid-cols-[36px_minmax(0,1fr)_84px] max-[43.8125rem]:grid-cols-[36px_minmax(0,1fr)_auto]";
  }
  return "grid-cols-[36px_minmax(0,1fr)]";
}

/** One quest. Its details can open under it. */
export function QuestRowItem({
  quest,
  row,
  isOpen,
  inline,
  onPress,
  onAdd,
  onDetails,
  children,
}: {
  quest: Quest;
  row: QuestRow;
  isOpen: boolean;
  /** Whether details open under the row, which then says if they are. */
  inline: boolean;
  onPress: (quest: Quest, button: HTMLElement) => void;
  onAdd: (quest: Quest, button: HTMLElement) => void;
  /** Moves focus to the details beside the list, which come after all of it. */
  onDetails: () => void;
  children: ReactNode;
}) {
  const id = questRowId(quest);
  const { maps, side } = row;
  return (
    <li {...QUEST_ROW}>
      <div
        className={cn(
          "relative flex items-center border-l-[3px] border-t group-data-[told=true]/board:scroll-mb-24 border-t-[var(--color-border)]",
          isOpen
            ? "border-l-[var(--color-primary)] bg-[var(--color-selected)]"
            : "border-l-transparent hover:bg-[var(--color-divider)]",
        )}
      >
        <button
          id={id}
          type="button"
          aria-pressed={inline ? undefined : isOpen}
          aria-expanded={inline ? isOpen : undefined}
          aria-controls={inline && isOpen ? `${id}-details` : undefined}
          onClick={onSinglePress((button) => onPress(quest, button))}
          className={cn(
            "grid min-h-14 min-w-0 flex-1 items-center gap-x-3 py-2 pl-[13px] pr-4 text-left max-[43.8125rem]:py-2.5 max-[43.8125rem]:pl-[9px] max-[43.8125rem]:pr-3",
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
            columns(row),
          )}
        >
          <TraderPicture
            trader={quest.trader}
            className="size-9 max-sm:size-9 max-[43.8125rem]:row-span-2"
          />
          <span className="min-w-0 max-[43.8125rem]:row-span-2">
            <span className="block leading-[1.3]">
              <b className="font-semibold">{row.name}</b>
              {row.only !== "" && (
                <span className="text-13 text-[var(--color-muted-foreground)]"> {row.only}</span>
              )}
              <span className="sr-only">, {row.traderName}.</span>
            </span>{" "}
            <span
              className={cn(
                "block truncate text-13 leading-[1.35] max-[43.8125rem]:line-clamp-2 max-[43.8125rem]:whitespace-normal",
                row.isLocked ? "text-[var(--color-worse)]" : "text-[var(--color-muted-foreground)]",
              )}
            >
              {row.line}
            </span>
          </span>{" "}
          {maps !== "" && (
            <span
              className={cn(
                "text-right text-13 text-[var(--color-muted-foreground)] max-[43.8125rem]:col-start-3 max-[43.8125rem]:max-w-[86px] max-[43.8125rem]:text-12",
                side === ""
                  ? "max-[43.8125rem]:row-span-2 max-[43.8125rem]:row-start-1"
                  : "max-[43.8125rem]:row-start-2 max-[43.8125rem]:self-start",
              )}
            >
              {maps}
            </span>
          )}{" "}
          {side !== "" && (
            <span
              className={cn(
                "text-right text-13 max-[43.8125rem]:col-start-3 max-[43.8125rem]:row-start-1",
                row.isReady ? "text-[var(--color-better)]" : "text-[var(--color-foreground-2)]",
                maps === "" ? "max-[43.8125rem]:row-span-2" : "max-[43.8125rem]:self-end",
              )}
            >
              {side}
            </span>
          )}
        </button>
        {isOpen && !inline && (
          <Button
            onClick={onDetails}
            className="pointer-events-none absolute right-3 h-11 px-3.5 text-13 font-semibold opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100"
          >
            Go to details
          </Button>
        )}
        {row.canAdd && (
          <Button
            variant="secondary"
            aria-label={row.addLabel}
            onClick={onSinglePress((button) => onAdd(quest, button))}
            className="mr-3 h-11 px-3.5 text-13 font-semibold text-[var(--color-primary-text)] max-[43.8125rem]:mr-2.5 max-[43.8125rem]:px-3"
          >
            Add
          </Button>
        )}
      </div>
      {children !== null && (
        <div
          id={`${id}-details`}
          className="border-t border-[var(--color-border)] bg-[var(--color-muted)] p-4"
        >
          {children}
        </div>
      )}
    </li>
  );
}
