import { useState } from "react";
import { cn } from "@tarkov/ui";

/** The traders' ids in the game, which their pictures are named after. */
export const TRADER_IDS: Readonly<Record<string, string>> = {
  prapor: "54cb50c76803fa8b248b4571",
  therapist: "54cb57776803fa99248b456e",
  skier: "58330581ace78e27b8b10cee",
  peacekeeper: "5935c25fb3acc3127c3d8cd9",
  mechanic: "5a7c2eca46aef81a7ca2145d",
  ragman: "5ac3b934156ae10c4430e83c",
  jaeger: "5c0647fdd443bc2504c2d371",
  fence: "579dc571d53a0658a154fbec",
  lightkeeper: "638f541a29ffd1183d187f57",
  "btr-driver": "656f0f98d80a697f855d34b1",
  ref: "6617beeaa9cfa777ca915b7c",
};

/** A trader's face, beside their name. One that fails to load leaves the square empty. */
export function TraderPicture({ trader, className }: { trader: string; className?: string }) {
  const id = TRADER_IDS[trader];
  const [failed, setFailed] = useState(false);
  return (
    <span
      aria-hidden
      className={cn(
        "size-12 shrink-0 overflow-hidden rounded-[var(--radius)] bg-[var(--color-muted)] max-sm:size-8",
        className,
      )}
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
