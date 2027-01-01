import type { WeaponListItem } from "@tarkov/data";
import { GunPicture } from "../../builds/gun-picture.js";
import type { BenchStat } from "./bench-stats.js";
import { pictureCaption, type BuildPicture } from "./picture.js";
import { StatRow } from "./stat-row.js";

/**
 * The build at a glance: a small picture of the gun beside its stats. The game's data has pictures
 * of presets only, so the picture is the closest one, and its tooltip says so.
 */
export function BuildStrip({
  weapon,
  picture,
  parts,
  stats,
  whose = "your",
}: {
  weapon: WeaponListItem;
  picture: BuildPicture;
  /** Parts on the build. */
  parts: number;
  stats: readonly BenchStat[];
  /** Whose parts the tooltip speaks of: the player's, or a shared build's. */
  whose?: "your" | "its";
}) {
  return (
    <div className="@container flex overflow-clip rounded-[var(--radius-panel)] bg-[var(--color-card)]">
      <GunPicture
        picture={picture}
        weaponId={weapon.id}
        title={pictureCaption(picture, parts, whose)}
        className="w-[196px] shrink-0 px-2.5 py-1.5 max-sm:hidden @min-[54rem]:h-20"
      />
      <StatRow stats={stats} />
    </div>
  );
}
