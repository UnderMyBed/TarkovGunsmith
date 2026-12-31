import { useState } from "react";
import { TarkovIcon, cn } from "@tarkov/ui";

/**
 * A part's picture on the bench's grey. Decoration: the part's name is always beside it. One that
 * fails to load leaves the grey square.
 */
export function PartPicture({ itemId, className }: { itemId: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius)]",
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
