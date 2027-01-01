import { useId } from "react";
import { Card, cn, focusRing } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { ALL_MAPS, type QuestMap } from "./maps.js";

/** A phone has room for this many maps as buttons. The rest are in a list under them. */
const PHONE_CHIPS = 3;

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
            isOnPhone={i < PHONE_CHIPS}
            onPress={() => onPick(slug)}
          />
        ))}
        <Chip
          name="All maps"
          count={total}
          isOn={map === null}
          isOnPhone={false}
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

function Chip({
  name,
  count,
  isOn,
  isOnPhone,
  onPress,
}: {
  name: string;
  count: number;
  isOn: boolean;
  isOnPhone: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onPress}
      className={cn(
        "inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border px-3 font-semibold",
        isOnPhone
          ? "max-[43.8125rem]:flex-1 max-[43.8125rem]:justify-center max-[43.8125rem]:px-2"
          : "max-[43.8125rem]:hidden",
        isOn
          ? "border-[var(--color-primary)] bg-[var(--color-selected)] text-[var(--color-primary-text)]"
          : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
        focusRing,
      )}
    >
      {name}{" "}
      <span
        className={cn(
          "font-mono text-12 font-medium",
          !isOn && "text-[var(--color-muted-foreground)]",
        )}
      >
        {count}
      </span>
    </button>
  );
}
