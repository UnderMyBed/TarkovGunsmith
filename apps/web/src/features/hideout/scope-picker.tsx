import { Card, cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { Chip } from "../lists/chip.js";
import { NEXT_ID, WAY_ID } from "./choice.js";
import type { HideoutView } from "./needs.js";
import { goalChoices, scopeCounts, wayText } from "./stations.js";
import type { Scope } from "./upgrades.js";

/** How the choices above a list fill a phone's width. */
export const PICK =
  "max-[43.8125rem]:flex-1 max-[43.8125rem]:justify-center max-[43.8125rem]:whitespace-normal max-[43.8125rem]:px-2 max-[43.8125rem]:text-center max-[43.8125rem]:text-sm max-[43.8125rem]:leading-[1.2]";

/** What to build: the next upgrades, everything, or the way to one. */
export function ScopePicker({
  view,
  scope,
  onPick,
}: {
  view: HideoutView;
  scope: Scope;
  onPick: (value: string) => void;
}) {
  const counts = scopeCounts(view);
  const goal = typeof scope === "string" ? null : scope;
  return (
    <Card role="group" aria-labelledby="hideout-scope" className="px-4 py-3.5">
      <h2 id="hideout-scope" className="mb-2 text-13 text-[var(--color-muted-foreground)]">
        What do you want to build?
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <Chip
          id={NEXT_ID}
          name="Your next upgrades"
          count={counts.next}
          isOn={scope === "next"}
          className={PICK}
          onPress={() => onPick("next")}
        />
        <Chip
          name="Everything left"
          count={counts.all}
          isOn={scope === "all"}
          className={PICK}
          onPress={() => onPick("all")}
        />
        <select
          aria-label="Aim for one station"
          value={goal?.key ?? ""}
          onChange={(e) => onPick(e.target.value || "next")}
          className={cn(
            SELECT,
            "w-[18.75rem] max-w-full max-[43.8125rem]:w-full",
            // With large text on a phone its choices are longer than the screen is wide.
            "max-[15rem]:h-[4.25rem] max-[15rem]:whitespace-normal max-[15rem]:leading-[1.2]",
            goal !== null &&
              "border-[var(--color-primary)] bg-[var(--color-selected)] text-[var(--color-primary-text)]",
          )}
        >
          <option value="">Aim for one station</option>
          {goalChoices(view).map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {goal !== null && (
        <p
          id={WAY_ID}
          tabIndex={-1}
          className="mt-2.5 max-w-[90ch] scroll-mt-20 text-[var(--color-foreground-2)] outline-none"
        >
          {wayText(view, goal)}
        </p>
      )}
    </Card>
  );
}
