import { useState } from "react";
import { TarkovIcon, cn } from "@tarkov/ui";

/** An item as the game's stash shows it. Its name is beside it, so one that fails to load is blank. */
export function ItemPicture({ item, className }: { item: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden
      className={cn(
        "block h-10 w-10 shrink-0 overflow-hidden rounded-[var(--radius)] bg-[var(--color-muted)]",
        className,
      )}
    >
      {failed !== item && (
        <TarkovIcon
          itemId={item}
          className="block h-full w-full object-contain brightness-125"
          onError={() => setFailed(item)}
        />
      )}
    </span>
  );
}
