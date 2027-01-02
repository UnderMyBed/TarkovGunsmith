import { useId } from "react";
import { Card, cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { Chip } from "../lists/chip.js";
import { ALL_MAPS, type QuestMap } from "./maps.js";

/** A phone has room for this many maps as buttons. The rest are in a list under them. */
const PHONE_CHIPS = 3;
const ON_PHONE = "max-[43.8125rem]:flex-1 max-[43.8125rem]:justify-center max-[43.8125rem]:px-2";
const NOT_ON_PHONE = "max-[43.8125rem]:hidden";

/** The maps the player's quests are on, to pick one or all of them. */
export function MapPicker({
  maps,
  map,
  total,
  onPick,
}: {
  maps: readonly QuestMap[];
  /** The map shown, or `null` for all. */
  map: string | null;
  /** How many quests the player has, on a map or not. */
  total: number;
  onPick: (map: string) => void;
}) {
  const title = useId();
  const others = maps.slice(PHONE_CHIPS);
  const isListed = map === null || others.some(({ slug }) => slug === map);
  return (
    <Card role="group" aria-labelledby={title} className="px-4 py-3.5">
      <h2 id={title} className="mb-2 text-13 text-[var(--color-muted-foreground)]">
        Pick a map. The number is how many of your quests you can work on there.
      </h2>
      <div className="flex flex-wrap gap-2">
        {maps.map(({ slug, shortName, count }, i) => (
          <Chip
            key={slug}
            name={shortName}
            count={count}
            isOn={slug === map}
            className={i < PHONE_CHIPS ? ON_PHONE : NOT_ON_PHONE}
            onPress={() => onPick(slug)}
          />
        ))}
        <Chip
          name="All maps"
          count={total}
          isOn={map === null}
          className={NOT_ON_PHONE}
          onPress={() => onPick(ALL_MAPS)}
        />
        <select
          aria-label="Map"
          value={isListed ? (map ?? ALL_MAPS) : ""}
          onChange={(e) => e.target.value !== "" && onPick(e.target.value)}
          className={cn(SELECT, "w-full min-[43.8125rem]:hidden")}
        >
          <option value="">Another map</option>
          {others.map(({ slug, name, count }) => (
            <option key={slug} value={slug}>
              {name}, {count}
            </option>
          ))}
          <option value={ALL_MAPS}>All maps, {total}</option>
        </select>
      </div>
    </Card>
  );
}
