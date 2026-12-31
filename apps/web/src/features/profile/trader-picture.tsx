import { useState } from "react";
import { useTraders } from "@tarkov/data";

/** A trader's face, beside their name. One that fails to load leaves the square empty. */
export function TraderPicture({ trader }: { trader: string }) {
  const id = useTraders().data?.find((t) => t.normalizedName === trader)?.id;
  const [failed, setFailed] = useState(false);
  return (
    <span
      aria-hidden
      className="h-12 w-12 shrink-0 overflow-hidden rounded-[var(--radius)] bg-[var(--color-muted)] max-sm:h-8 max-sm:w-8"
    >
      {id !== undefined && !failed && (
        <img
          src={`https://assets.tarkov.dev/${id}.webp`}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
