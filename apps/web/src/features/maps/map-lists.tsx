import { Card, cn } from "@tarkov/ui";
import { BossList } from "./boss-list.js";
import { ExitList } from "./exit-list.js";
import { MapQuestList } from "./quest-list.js";
import { TakeList } from "./take-list.js";
import type { MapBoardState, MapTab } from "./use-map-board.js";

/** Everything that is on the map and more, as lists: the page works without the map. */
export function MapLists({ board, className }: { board: MapBoardState; className?: string }) {
  const { tab, things, hasQuests, questCount, take } = board;
  const tabs: readonly { tab: MapTab; label: string; count: number | null }[] = [
    { tab: "quests", label: "Quests", count: hasQuests ? questCount : null },
    { tab: "exits", label: "Ways out", count: things.exits.length || null },
    { tab: "bosses", label: "Bosses", count: things.bosses.length },
    { tab: "take", label: "Take", count: take.length || null },
  ];
  return (
    <Card
      role="region"
      aria-label="Lists"
      // Focus that goes up the page stops under the map, not behind it. What has it can be the
      // hidden box in the middle of a tick.
      className="overflow-clip [@media(min-height:40rem)]:max-[62.5rem]:[&_:is(button,input,a)]:scroll-mt-[calc(var(--map-height,0px)+2rem)]"
    >
      <div role="group" aria-label="Show" className="flex border-b border-[var(--color-border)]">
        {tabs.map(({ tab: one, label, count }) => (
          <button
            key={one}
            type="button"
            aria-pressed={one === tab}
            onClick={() => board.pickTab(one)}
            className={cn(
              "min-h-12 min-w-0 flex-1 border-l border-[var(--color-border-strong)] px-1 text-sm leading-tight first:border-l-0 max-[80.0625rem]:px-0.5 max-[80.0625rem]:text-13 max-[43.8125rem]:min-h-[54px]",
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
              one === tab
                ? "bg-[var(--color-selected)] font-semibold text-[var(--color-primary-text)]"
                : "text-[var(--color-foreground-2)] hover:text-[var(--color-foreground)]",
            )}
          >
            {label}
            {count !== null && (
              <>
                {" "}
                <span className="ml-0.5 font-mono text-12 font-normal text-[var(--color-muted-foreground)] max-[43.8125rem]:ml-0 max-[43.8125rem]:block">
                  {count}
                </span>
              </>
            )}
          </button>
        ))}
      </div>
      <div className={cn("relative overflow-auto overscroll-contain", className)}>
        {tab === "quests" && <MapQuestList board={board} />}
        {tab === "exits" && <ExitList board={board} />}
        {tab === "bosses" && <BossList board={board} />}
        {tab === "take" && <TakeList board={board} />}
      </div>
    </Card>
  );
}
