import { Link } from "@tanstack/react-router";
import { Card, cn } from "@tarkov/ui";
import { takeTiles } from "../quests/raid.js";
import type { QuestView } from "../quests/view.js";
import { PANEL_LINK } from "./panel.js";
import { QuestLinks, TakeLinks, useCut } from "./raid-lists.js";
import { CellHeading } from "./raid-on-map.js";
import { HOME_TITLE } from "./title.js";
import { allQuestsText, looseRows, looseText } from "./raid-view.js";

/** The player's quests when none of them is on a particular map. */
export function RaidAnywhere({ view }: { view: QuestView }) {
  const all = view.yours.length;
  const anyMap = looseRows(view, "anyMap");
  const unlisted = looseRows(view, "unlisted");
  const { shown, button } = useCut(anyMap);
  const link = (
    <Link to="/quests" className={PANEL_LINK}>
      {allQuestsText(all)}
    </Link>
  );
  const hasRaid = anyMap.length + unlisted.length > 0;
  return (
    <div>
      <div className="mb-3.5">
        <h1 className={HOME_TITLE}>Your quests</h1>
        <p className="mt-[3px] text-[var(--color-foreground-2)]">
          {unlisted.length > 0
            ? "The game data doesn’t say where some of them are done."
            : looseText(anyMap.length, all)}
        </p>
        {!hasRaid && link}
      </div>
      {hasRaid && (
        <Card
          role="region"
          aria-label="Your quests"
          className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] max-[53.75rem]:grid-cols-1"
        >
          <div className="min-w-0 p-4 max-sm:py-3.5">
            <CellHeading title={anyMap.length > 0 ? "Do on any map" : "Map not listed"}>
              {link}
            </CellHeading>
            {shown.length > 0 && <QuestLinks rows={shown} />}
            {button}
            {anyMap.length > 0 && unlisted.length > 0 && (
              <h3 className="mt-2.5 text-sm font-semibold">Map not listed</h3>
            )}
            {unlisted.length > 0 && <QuestLinks rows={unlisted} />}
          </div>
          <div
            className={cn(
              "min-w-0 border-l border-[var(--color-border)] p-4 max-sm:py-3.5",
              "max-[53.75rem]:border-l-0 max-[53.75rem]:border-t",
            )}
          >
            <CellHeading title="Take with you" />
            <TakeLinks tiles={takeTiles(view, null)} isWide={false} />
          </div>
        </Card>
      )}
    </div>
  );
}
