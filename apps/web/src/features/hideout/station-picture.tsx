import { useState } from "react";
import { cn } from "@tarkov/ui";

/** A station as the game draws it. Its name is beside it, so one that fails to load is blank. */
export function StationPicture({ picture, className }: { picture: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden
      className={cn(
        "block size-9 shrink-0 overflow-hidden rounded-[5px] bg-[var(--color-tile)]",
        className,
      )}
    >
      {picture !== "" && failed !== picture && (
        <img
          src={picture}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(picture)}
        />
      )}
    </span>
  );
}
