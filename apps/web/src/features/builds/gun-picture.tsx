import { useState } from "react";
import { WeaponSilhouette, cn, iconUrl } from "@tarkov/ui";
import type { BuildPicture } from "../builder/bench/picture.js";

/** A build's picture on a card. Decoration: the card names the gun beside it. */
export function GunPicture({
  picture,
  weaponId,
  className,
}: {
  picture: BuildPicture;
  weaponId: string;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      className={cn("block overflow-hidden bg-[var(--color-bench)] px-[5%] py-[3%]", className)}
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
