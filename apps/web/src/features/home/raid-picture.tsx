import { Link } from "@tanstack/react-router";
import type { MapDrawing } from "@tarkov/data";
import { buttonVariants, cn, focusRing } from "@tarkov/ui";
import { plural } from "../text/words.js";
import type { RaidBoss } from "./raid-bosses.js";
import { cropMap, type RaidPlace } from "./raid-crop.js";

/** What "See the map" goes to. */
export const RAID_MAP_ID = "home-map";

/** The part of the map with the player's quests, which opens all of it. */
export function RaidPicture({
  slug,
  name,
  drawing,
  image,
  places,
  lastNumber,
  onFail,
}: {
  slug: string;
  name: string;
  drawing: MapDrawing;
  image: string;
  places: readonly RaidPlace[];
  /** The highest number in the list beside it. */
  lastNumber: number;
  onFail: () => void;
}) {
  const listed = places.map((place) => ({
    ...place,
    quests: place.quests.filter((number) => number <= lastNumber),
  }));
  const { aspect, left, top, width, pins } = cropMap(drawing, listed);
  return (
    <>
      <Link
        to="/maps"
        search={{ map: slug }}
        data-crop=""
        aria-label={`${name} map, with ${plural(pins.length, "place")} to go`}
        className={cn(
          "relative block overflow-hidden rounded-[var(--radius)] bg-[var(--color-background)]",
          focusRing,
        )}
        style={{ aspectRatio: aspect }}
      >
        <img
          src={`/maps/${image}`}
          alt=""
          onError={onFail}
          className="absolute block max-w-none"
          style={{ left: `${left}%`, top: `${top}%`, width: `${width}%` }}
        />
        {pins.map(({ x, y, label }) => {
          // Half of a pin, in pixels, so that none is cut off at the picture's edge.
          const half = Math.max(16, label.length * 3.5 + 8);
          return (
            <span
              key={`${x} ${y}`}
              aria-hidden
              data-pin=""
              className="absolute h-5 min-w-5 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[var(--color-primary)] px-1.5 text-center font-mono text-11 font-semibold leading-5 text-[var(--color-primary-foreground)] ring-2 ring-[var(--color-background)]"
              style={{
                left: `clamp(${half}px, ${x}%, calc(100% - ${half}px))`,
                top: `clamp(14px, ${y}%, calc(100% - 14px))`,
              }}
            >
              {label}
            </span>
          );
        })}
      </Link>
      <p className="mt-1 text-12 text-[var(--color-muted-foreground)]">
        Map from tarkov.dev, CC BY-NC-SA 4.0, changed
      </p>
    </>
  );
}

const OpenMap = ({ slug, className }: { slug: string; className?: string }) => (
  <Link
    to="/maps"
    search={{ map: slug }}
    className={cn(buttonVariants(), "h-11 font-semibold", className)}
  >
    Open the map
  </Link>
);

/** Each boss with where it is. */
export const BossRows = ({ slug, bosses }: { slug: string; bosses: readonly RaidBoss[] }) => (
  <>
    <h3 className="mt-2.5 text-sm font-semibold">Bosses</h3>
    <ul className="text-13">
      {bosses.map(({ name, chance, text }) => (
        <li key={name} className="flex justify-between gap-3 py-1 leading-[1.4]">
          <span className="min-w-0">
            <b className="font-semibold">{name}</b>{" "}
            <span className="text-[var(--color-muted-foreground)]">{text}</span>
          </span>{" "}
          <span className="font-mono">{chance}</span>
        </li>
      ))}
    </ul>
    <OpenMap slug={slug} className="mt-2.5 w-full" />
  </>
);

/** The same in a sentence, for a panel with less in it. */
export const BossLine = ({
  slug,
  bosses,
  className,
}: {
  slug: string;
  bosses: readonly RaidBoss[];
  className?: string;
}) => (
  <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-1", className)}>
    <p className="min-w-0 flex-[1_1_190px] text-13 leading-[1.4]">
      {bosses.length === 0
        ? "No bosses on this map."
        : `Bosses: ${bosses.map(({ short }) => short).join(", ")}`}
    </p>
    <OpenMap slug={slug} className="max-sm:mt-1 max-sm:w-full" />
  </div>
);
