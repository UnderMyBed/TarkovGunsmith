import { Link } from "@tanstack/react-router";
import { buttonVariants, cn, focusRing } from "@tarkov/ui";
import { DETAIL_LINK } from "../lists/details.js";
import { TraderPicture } from "../profile/trader-picture.js";
import { ListNote, ListPart } from "./list-parts.js";
import { MapStepRow } from "./map-step.js";
import type { MapQuest } from "./places.js";
import type { MapBoardState } from "./use-map-board.js";

/** What to do on the map for each of the player's quests. */
export function MapQuestList({ board }: { board: MapBoardState }) {
  const { plan, map } = board;
  if (!board.hasQuests) return <NoQuests />;
  const isEmpty = plan.quests.length === 0 && plan.anywhere.length === 0;
  return (
    <>
      {isEmpty && <ListNote>{`None of your quests need ${map.name}.`}</ListNote>}
      <ul>
        {plan.quests.map((quest) => (
          <li
            key={quest.quest.slug}
            className="border-t border-[var(--color-border)] first:border-t-0"
          >
            <QuestSteps board={board} quest={quest} />
          </li>
        ))}
      </ul>
      {plan.anywhere.length > 0 && (
        <ListPart title={`Anywhere ${/^The /.test(map.name) ? "in" : "on"} ${map.name}`}>
          <ul>
            {plan.anywhere.map((step) => (
              <li key={step.key}>
                <MapStepRow board={board} step={step} showsQuest />
              </li>
            ))}
          </ul>
        </ListPart>
      )}
      <div className="mt-2 border-t border-[var(--color-border)] px-4 py-1 text-13">
        <Link to="/quests" className={DETAIL_LINK}>
          See everything each quest asks for
        </Link>
      </div>
    </>
  );
}

function QuestSteps({ board, quest }: { board: MapBoardState; quest: MapQuest }) {
  const { slug, name, trader } = quest.quest;
  return (
    <>
      <h3 className="flex items-center gap-2.5 px-4 pb-1.5 pt-3 font-semibold">
        <TraderPicture trader={trader} className="size-7 max-sm:size-7" />
        {name}
      </h3>
      <ul>
        {quest.steps.map((step) => (
          <li key={step.key}>
            <MapStepRow board={board} step={step} />
          </li>
        ))}
      </ul>
      {quest.foldable > 0 && (
        <button
          type="button"
          aria-expanded={!quest.isFolded}
          onClick={() => board.toggleFold(slug)}
          className={cn(
            "mb-1 ml-[52px] mr-4 min-h-11 rounded-[var(--radius)] text-left text-13 text-[var(--color-primary-text)] hover:underline",
            focusRing,
          )}
        >
          {quest.isFolded ? `Show ${quest.foldable} optional places` : "Hide the optional places"}
        </button>
      )}
    </>
  );
}

const NoQuests = () => (
  <div className="px-4 py-3 text-13 text-[var(--color-foreground-2)]">
    <p>
      Add the quests you have and this map shows where to go for each one, and which keys to bring.
    </p>
    <Link to="/quests" className={cn(buttonVariants(), "mt-2.5 h-11 text-13")}>
      Add your quests
    </Link>
  </div>
);
