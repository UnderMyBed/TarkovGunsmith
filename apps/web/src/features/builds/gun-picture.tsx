import { useState } from "react";
import { WeaponSilhouette, cn, iconUrl } from "@tarkov/ui";
import type { BuildPicture } from "../builder/bench/picture.js";

/** A build's picture. Decoration: the gun is named beside it. */
export function GunPicture({
  picture,
  weaponId,
  className,
  title,
}: {
  picture: BuildPicture;
  weaponId: string;
  className?: string;
  /** What the picture shows, on hover. */
  title?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      title={title}
      className={cn(
        "block overflow-hidden bg-linear-to-b from-[var(--color-tile)] to-[var(--color-tile-2)] px-[5%] py-[3%]",
        className,
      )}
    >
      {failed === picture.itemId ? (
        <WeaponSilhouette itemId={weaponId} alt="" className="h-full w-full object-contain" />
      ) : (
        <img
          src={iconUrl(picture.itemId, "512")}
          alt=""
          loading="lazy"
          className="h-full w-full object-contain"
          onError={() => setFailed(picture.itemId)}
        />
      )}
    </span>
  );
}
