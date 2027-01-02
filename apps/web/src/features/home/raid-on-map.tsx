import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { MapData } from "@tarkov/data";
import { Card, cn } from "@tarkov/ui";
import { useMediaQuery } from "../builder/use-narrow-layout.js";
import { readChoices } from "../maps/kept.js";
import type { QuestMap } from "../quests/maps.js";
import { takeTiles } from "../quests/raid.js";
import type { QuestView } from "../quests/view.js";
import { PANEL_LINK } from "./panel.js";
import { raidBosses } from "./raid-bosses.js";
import { QuestLinks, TakeLinks, useCut } from "./raid-lists.js";
import { BossLine, BossRows, RAID_MAP_ID, RaidPicture } from "./raid-picture.js";
import { allQuestsText, looseRows, raidPlan } from "./raid-view.js";

/** What `max-sm:` matches. */
const PHONE_QUERY = "not all and (min-width: 40rem)";
/** With more quests than this beside them, there is room for a row per boss. */
const MANY_QUESTS = 5;

const CELL = "min-w-0 p-4 max-sm:py-3.5";
const UNDER = "border-t border-[var(--color-border)]";
/** Beside the cell before it, or under it where the columns are one. */
const BESIDE =
  "border-l border-[var(--color-border)] max-[53.75rem]:border-l-0 max-[53.75rem]:border-t";

export function CellHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="-mt-2.5 mb-0.5 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
      <h2 className="text-lg font-semibold leading-tight">{title}</h2>
      {children}
    </div>
  );
}

/** One map: where its quests are, what to do for them, and what to bring. */
export function RaidOnMap({
  view,
  maps,
  map,
  trouble,
}: {
  view: QuestView;
  maps: MapData | null;
  map: QuestMap;
  trouble?: ReactNode;
}) {
  const { slug, name } = map;
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [hasFailed, setHasFailed] = useState(false);
  const [{ mode: keptMode }] = useState(readChoices);
  const { rows, places } = useMemo(() => raidPlan(view, maps, slug), [view, maps, slug]);
  const take = useMemo(() => takeTiles(view, slug), [view, slug]);
  const loose = useMemo(() => looseRows(view, "anyMap"), [view]);
  const { shown, button } = useCut(rows);

  const gameMap = maps?.maps.find((one) => one.slug === slug);
  const mode = maps?.gameModes.includes(keptMode) === true ? keptMode : "pvp";
  const bosses = gameMap === undefined ? [] : raidBosses(gameMap, mode);
  const drawing = gameMap?.drawing ?? null;
  const image = drawing?.floors[0]?.image ?? null;
  const hasPicture = drawing !== null && image !== null && places.length > 0 && !hasFailed;
  const numbered = shown.filter(({ number }) => number !== null);
  const others = shown.filter(({ number }) => number === null);

  const picture = hasPicture && (
    <div
      id={RAID_MAP_ID}
      // So that "See the map" moves the focus here, and not only the page.
      tabIndex={-1}
      className={cn(CELL, "outline-none", isPhone && UNDER)}
    >
      <h2 className="sr-only">Map</h2>
      <RaidPicture
        slug={slug}
        name={name}
        drawing={drawing}
        image={image}
        places={places}
        lastNumber={numbered.length}
        onFail={() => setHasFailed(true)}
      />
      {rows.length > MANY_QUESTS && bosses.length > 0 ? (
        <BossRows slug={slug} bosses={bosses} />
      ) : (
        <BossLine slug={slug} bosses={bosses} className="mt-2" />
      )}
    </div>
  );
  return (
    <Card
      role="region"
      aria-label="Next raid"
      className={cn(
        "grid",
        hasPicture
          ? "grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,0.8fr)] max-[73.75rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
          : "grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]",
        "max-[53.75rem]:grid-cols-1",
      )}
    >
      {!isPhone && picture}
      <div className={cn(CELL, hasPicture && !isPhone && BESIDE)}>
        <CellHeading title="Do here">
          <span className="flex flex-wrap gap-x-4">
            {hasPicture && isPhone && (
              <a href={`#${RAID_MAP_ID}`} className={PANEL_LINK}>
                See the map
              </a>
            )}
            <Link to="/quests" className={PANEL_LINK}>
              {allQuestsText(view.yours.length)}
            </Link>
          </span>
        </CellHeading>
        {numbered.length > 0 && <QuestLinks rows={numbered} map={slug} />}
        {numbered.length > 0 && others.length > 0 && (
          <h3 className="mt-2.5 text-sm font-semibold">Anywhere on this map</h3>
        )}
        {others.length > 0 && <QuestLinks rows={others} map={slug} />}
        {button}
        {loose.length > 0 && (
          <p className="mt-2 text-13 text-[var(--color-muted-foreground)]">
            On any map: {loose.map(({ quest }) => quest.name).join(", ")}
          </p>
        )}
      </div>
      <div
        className={cn(
          CELL,
          BESIDE,
          hasPicture &&
            "max-[73.75rem]:col-span-full max-[73.75rem]:border-l-0 max-[73.75rem]:border-t",
        )}
      >
        <CellHeading title="Take with you" />
        <TakeLinks tiles={take} map={slug} isWide={hasPicture} />
      </div>
      {isPhone && picture}
      {Boolean(trouble) && <div className={cn("col-span-full px-4 py-2.5", UNDER)}>{trouble}</div>}
      {!hasPicture && gameMap !== undefined && (
        <BossLine slug={slug} bosses={bosses} className={cn("col-span-full px-4 py-2.5", UNDER)} />
      )}
    </Card>
  );
}
