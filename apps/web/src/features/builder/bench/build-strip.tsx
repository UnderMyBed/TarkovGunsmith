import type { WeaponListItem } from "@tarkov/data";
import { GunPicture } from "../../builds/gun-picture.js";
import type { BenchStat } from "./bench-stats.js";
import { pictureCaption, type BuildPicture } from "./picture.js";
import { StatRow } from "./stat-row.js";

/**
 * The build at a glance: a small picture of the gun beside its stats. The game's data has pictures
 * of presets only, so the picture is the closest one, which {@link PictureNote} says.
 */
export function BuildStrip({
  weapon,
  picture,
  stats,
}: {
  weapon: WeaponListItem;
  picture: BuildPicture;
  stats: readonly BenchStat[];
}) {
  return (
    <div className="@container flex overflow-clip rounded-[var(--radius-panel)] bg-[var(--color-card)]">
      <GunPicture
        picture={picture}
        weaponId={weapon.id}
        className="w-[196px] shrink-0 px-2.5 py-1.5 max-sm:hidden @min-[54rem]:h-20"
      />
      <StatRow stats={stats} />
    </div>
  );
}

/** What the small picture shows, when it is not this very build. Hidden where the picture is. */
export function PictureNote({
  picture,
  parts,
  whose,
}: {
  picture: BuildPicture;
  /** Parts on the build. */
  parts: number;
  whose: "your" | "its";
}) {
  if (picture.exact) return null;
  return (
    <p className="text-13 text-[var(--color-muted-foreground)] max-sm:hidden">
      {pictureCaption(picture, parts, whose)}
    </p>
  );
}
