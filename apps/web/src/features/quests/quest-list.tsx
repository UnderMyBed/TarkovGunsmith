import type { ReactNode, Ref } from "react";
import type { Quest } from "@tarkov/data";
import { Card, cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { ListEmpty, ListGroup, ShowAll } from "../lists/list-group.js";
import { emptyText } from "./list.js";
import { QuestRowItem } from "./quest-row.js";
import { questRow } from "./row.js";
import type { QuestBoardState } from "./use-quest-board.js";

/** The player's quests, or the ones to start, locked, done or found, in groups. */
export function QuestList({
  board,
  ref,
  onPress,
  onAdd,
  onDetails,
  onShowAll,
  children,
}: {
  board: QuestBoardState;
  ref: Ref<HTMLDivElement>;
  onPress: (quest: Quest, button: HTMLElement) => void;
  onAdd: (quest: Quest, button: HTMLElement) => void;
  onDetails: () => void;
  /** Called with the first quest that was left out. */
  onShowAll: (next: Quest) => void;
  /** The open quest's details, when they go under its row. */
  children: ReactNode;
}) {
  const { list, view } = board;
  const showAll = () => {
    const count = list.groups.reduce((sum, { quests }) => sum + quests.length, 0);
    const next = board.questAt(count);
    if (next) onShowAll(next);
  };
  return (
    <Card
      ref={ref}
      role="region"
      aria-label="Quests"
      tabIndex={-1}
      className="overflow-hidden outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 max-[43.8125rem]:px-3">
        <Tabs board={board} />
        <select
          aria-label="Trader"
          value={board.board.trader ?? ""}
          onChange={(e) => board.setTrader(e.target.value || null)}
          className={cn(SELECT, "max-[43.8125rem]:w-full")}
        >
          <option value="">All traders</option>
          {board.traders.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {list.groups.map((group) => (
        <ListGroup key={group.title} {...group}>
          {group.quests.map((quest) => (
            <QuestRowItem
              key={quest.slug}
              quest={quest}
              row={questRow(view, quest, board.board)}
              isOpen={board.shown === quest}
              inline={board.inline}
              onPress={onPress}
              onAdd={onAdd}
              onDetails={onDetails}
            >
              {board.shown === quest ? children : null}
            </QuestRowItem>
          ))}
        </ListGroup>
      ))}
      {list.total === 0 && <ListEmpty>{emptyText(view, board.board)}</ListEmpty>}
      {list.isCut && <ShowAll total={list.total} onPress={showAll} />}
    </Card>
  );
}

function Tabs({ board }: { board: QuestBoardState }) {
  return (
    <div
      role="group"
      aria-label="Which quests"
      className="flex overflow-hidden rounded-[var(--radius)] border border-[var(--color-border-strong)] max-[43.8125rem]:w-full"
    >
      {board.tabs.map(({ tab, label, count }) => {
        const isOn = tab === board.board.tab && !board.isSearching;
        return (
          <button
            key={tab}
            type="button"
            aria-pressed={isOn}
            onClick={() => board.pickTab(tab)}
            className={cn(
              "h-11 whitespace-nowrap border-l border-[var(--color-border-strong)] px-3.5 text-sm first:border-l-0",
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
              "max-[43.8125rem]:h-[52px] max-[43.8125rem]:min-w-0 max-[43.8125rem]:flex-1 max-[43.8125rem]:px-0.5 max-[43.8125rem]:text-13 max-[43.8125rem]:leading-[1.2]",
              isOn
                ? "bg-[var(--color-selected)] font-semibold text-[var(--color-primary-text)]"
                : "text-[var(--color-foreground-2)] hover:text-[var(--color-foreground)]",
            )}
          >
            {label}{" "}
            <span className="ml-[5px] font-mono text-12 font-normal text-[var(--color-muted-foreground)] max-[43.8125rem]:ml-0 max-[43.8125rem]:block">
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
