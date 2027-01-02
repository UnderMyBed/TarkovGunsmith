import { Card, cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { Chip } from "../lists/chip.js";
import { AWAY } from "./craft-groups.js";
import { PICK } from "./scope-picker.js";

/** How long the player will be away, and whose crafts to show. */
export function AwayPicker({
  away,
  station,
  stations,
  onAway,
  onStation,
}: {
  away: number;
  station: string | null;
  stations: readonly { readonly slug: string; readonly name: string }[];
  onAway: (seconds: number) => void;
  onStation: (slug: string | null) => void;
}) {
  return (
    <Card role="group" aria-labelledby="hideout-away" className="px-4 py-3.5">
      <h2 id="hideout-away" className="mb-2 text-13 text-[var(--color-muted-foreground)]">
        When will you be back to collect?
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        {AWAY.map(({ seconds, label }) => (
          <Chip
            key={seconds}
            name={label}
            isOn={seconds === away}
            className={PICK}
            onPress={() => onAway(seconds)}
          />
        ))}
        <select
          aria-label="Station"
          value={station ?? ""}
          onChange={(e) => onStation(e.target.value || null)}
          className={cn(SELECT, "max-[43.8125rem]:w-full")}
        >
          <option value="">All stations</option>
          {stations.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </Card>
  );
}
