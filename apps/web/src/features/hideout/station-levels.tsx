import { Link } from "@tanstack/react-router";
import type { HideoutStation } from "@tarkov/data";
import { Button, Card, buttonVariants, cn } from "@tarkov/ui";
import { levelId } from "./choice.js";
import { LevelPicker } from "./level-picker.js";
import type { HideoutView } from "./needs.js";
import { levelOf } from "./player.js";
import { StationPicture } from "./station-picture.js";
import { levelText } from "./stations.js";

/** Past this many levels, a phone needs the whole width for them. */
const MANY_LEVELS = 4;
const ACTION = "h-11 px-[18px] text-15 font-semibold max-[43.8125rem]:w-full";

/** Every station, to say what level it is at. */
export function StationLevels({
  view,
  isFirstVisit,
  onPick,
  onDone,
}: {
  view: HideoutView;
  isFirstVisit: boolean;
  onPick: (station: HideoutStation, level: number) => void;
  onDone: () => void;
}) {
  return (
    <Card role="region" aria-labelledby="hideout-levels">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-[var(--color-border)] p-4">
        <div>
          <h2 id="hideout-levels" className="text-lg font-semibold leading-[1.45]">
            {isFirstVisit ? "Set what you have built" : "Your levels"}
          </h2>
          <p className="mt-0.5 max-w-[68ch] text-[var(--color-foreground-2)]">
            Tap the level of each station. Anything it needs is set for you.
            {isFirstVisit && " Your game edition may have started you with a bigger stash."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 max-[43.8125rem]:w-full max-[43.8125rem]:flex-col">
          {isFirstVisit && (
            <Link
              to="/profile"
              className={cn(
                buttonVariants({ variant: "secondary" }),
                ACTION,
                "text-[var(--color-primary-text)]",
              )}
            >
              Import from TarkovTracker
            </Link>
          )}
          <Button className={ACTION} onClick={onDone}>
            Show my upgrades
          </Button>
        </div>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-x-6 px-4 pb-3 pt-1 max-[43.8125rem]:grid-cols-1">
        {view.book.data.stations.map((station) => {
          const hasMany = station.levels.length > MANY_LEVELS;
          return (
            <li
              key={station.slug}
              className="flex items-center gap-3 border-b border-[var(--color-border)] py-2.5"
            >
              <StationPicture
                picture={station.picture}
                className={cn(
                  "size-11 max-[43.8125rem]:self-start",
                  hasMany && "max-[43.8125rem]:hidden",
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="mb-1.5 flex justify-between gap-2">
                  <b className="font-semibold">{station.name}</b>{" "}
                  <span className="text-13 text-[var(--color-muted-foreground)]">
                    {levelText(view, station)}
                  </span>
                </p>
                <LevelPicker
                  station={station}
                  level={levelOf(view, station.slug)}
                  onId={levelId(station.slug)}
                  onPick={(level) => onPick(station, level)}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
