import { useState } from "react";
import { WeaponSilhouette, cn, focusRing, iconUrl } from "@tarkov/ui";
import type { WeaponListItem } from "@tarkov/data";
import type { Area } from "./areas.js";
import { PICTURE_POINTS, pictureCaption, type BuildPicture as Picture } from "./picture.js";

export interface AreaLabel {
  readonly area: Area;
  /** Parts fitted in it. */
  readonly fitted: number;
}

/**
 * The build as the closest preset shows it, with a label per area of the gun. A label selects its
 * area's first part on the board. Lines from the labels to the gun show only on pictures they
 * were placed on by hand. The labels are left out at phone width, where the board is below.
 */
export function BuildPicture({
  weapon,
  picture,
  parts,
  areas = [],
  current = null,
  onArea,
  whose = "your",
}: {
  weapon: WeaponListItem;
  picture: Picture;
  /** Parts on the build. */
  parts: number;
  /** Left out on a build that is only looked at, which has no parts board to go to. */
  areas?: readonly AreaLabel[];
  /** The area of the selected slot. */
  current?: Area | null;
  onArea?: (area: Area) => void;
  /** Whose parts the caption speaks of: the player's, or a shared build's. */
  whose?: "your" | "its";
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const points = PICTURE_POINTS[picture.itemId];
  const alt = picture.name === null ? weapon.name : `${weapon.shortName}, ${picture.name} preset`;
  return (
    <div className="px-4 pb-1.5 pt-3.5 text-[var(--color-bench-ink)] max-sm:px-2.5 max-sm:pb-2.5">
      {areas.length > 0 && (
        <div role="group" aria-label="Areas of the gun" className="flex gap-2 max-sm:hidden">
          {areas.map(({ area, fitted }) => (
            <button
              key={area}
              type="button"
              aria-pressed={area === current}
              onClick={() => onArea?.(area)}
              className={cn(
                "h-8 min-w-0 flex-1 truncate rounded-[var(--radius)] text-13 font-semibold",
                area === current
                  ? "bg-[var(--color-bench-selected)]"
                  : "bg-[var(--color-bench-card)] hover:bg-[var(--color-bench-selected)]",
                focusRing,
              )}
            >
              {area} {fitted}
            </button>
          ))}
        </div>
      )}
      <div className="relative px-[5%] pt-3.5">
        {areas.length > 0 && points !== undefined && failed !== picture.itemId && (
          <svg
            aria-hidden
            data-testid="picture-lines"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full text-[var(--color-bench-line)] max-sm:hidden"
          >
            {areas.map(({ area }, i) => {
              const point = points[area];
              return point === undefined ? null : (
                <line
                  key={area}
                  x1={((i + 0.5) / areas.length) * 100}
                  y1="0"
                  x2={5 + 0.9 * point[0]}
                  y2={point[1] + 6}
                  stroke="currentColor"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
        )}
        {/* The box keeps its shape while the picture loads, and when it cannot. */}
        <div className="relative mx-auto aspect-[2.4] max-h-[420px] w-full">
          {failed === picture.itemId ? (
            <WeaponSilhouette
              itemId={weapon.id}
              alt={weapon.name}
              className="h-full w-full object-contain"
            />
          ) : (
            <img
              src={iconUrl(picture.itemId, "512")}
              alt={alt}
              className="h-full w-full object-contain"
              onError={() => setFailed(picture.itemId)}
            />
          )}
        </div>
      </div>
      <p className="mb-1.5 mt-0.5 text-13 text-[var(--color-bench-ink-2)]">
        {pictureCaption(picture, parts, whose)}
      </p>
    </div>
  );
}
