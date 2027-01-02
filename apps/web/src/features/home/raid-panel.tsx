import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useBuilderData, type BuilderDataSource, type MapData } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { Chip } from "../lists/chip.js";
import { chosenMap, questMaps } from "../quests/maps.js";
import type { QuestView } from "../quests/view.js";
import { plural } from "../text/words.js";
import { RaidAnywhere } from "./raid-anywhere.js";
import { RaidOnMap } from "./raid-on-map.js";
import { HOME_TITLE } from "./title.js";
import { whyText } from "./raid-view.js";

/** The map the player picked. Kept for the visit, which the data source lasts for. */
const kept = new WeakMap<BuilderDataSource, string>();

/** Where to go next and what to do there. `view` has at least one quest of the player's. */
export function HomeRaid({
  maps,
  trouble,
  view,
}: {
  /** `null` when they didn't load: what to do and take is known without them. */
  maps: MapData | null;
  /** Says so, and offers to ask again. */
  trouble?: ReactNode;
  view: QuestView;
}) {
  const visit = useBuilderData();
  const [choice, setChoice] = useState(() => kept.get(visit) ?? null);
  useEffect(() => {
    if (choice !== null) kept.set(visit, choice);
  }, [visit, choice]);
  const all = useMemo(() => questMaps(view), [view]);
  const slug = chosenMap(all, choice);
  const map = all.find((one) => one.slug === slug);
  if (map === undefined) return <RaidAnywhere view={view} />;
  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_300px]">
          <h1 className={HOME_TITLE}>Next raid: {map.name}</h1>
          <p className="mt-[3px] text-[var(--color-foreground-2)]">
            {whyText(map, view.yours.length, all)}
          </p>
        </div>
        {all.length > 1 && (
          <>
            <div
              role="group"
              aria-label="Map"
              className="flex min-w-0 flex-wrap gap-2 max-[73.75rem]:hidden"
            >
              {all.map(({ slug, shortName, count }) => (
                <Chip
                  key={slug}
                  name={shortName}
                  count={count}
                  isOn={slug === map.slug}
                  className="text-sm"
                  onPress={() => setChoice(slug)}
                />
              ))}
            </div>
            <select
              aria-label="Choose a map"
              value={map.slug}
              onChange={(e) => setChoice(e.target.value)}
              className={cn(SELECT, "hidden w-60 font-semibold max-[73.75rem]:block max-sm:w-full")}
            >
              {all.map(({ slug, name, count }) => (
                <option key={slug} value={slug}>
                  {name}, {plural(count, "quest")}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <RaidOnMap key={map.slug} view={view} maps={maps} map={map} trouble={trouble} />
    </div>
  );
}
