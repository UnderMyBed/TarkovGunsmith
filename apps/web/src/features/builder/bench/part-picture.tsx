import { useState } from "react";
import { TarkovIcon, cn } from "@tarkov/ui";

/**
 * A part's picture on slate, which dark parts stand out from. Decoration: the part's name is always beside it. One that
 * fails to load leaves the plain square.
 */
export function PartPicture({ itemId, className }: { itemId: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius)] bg-linear-to-b from-[var(--color-tile)] to-[var(--color-tile-2)]",
        className,
      )}
    >
      {failed !== itemId && (
        <TarkovIcon
          itemId={itemId}
          variant="base-image"
          className="h-full w-full object-contain"
          onError={() => setFailed(itemId)}
        />
      )}
    </span>
  );
}
