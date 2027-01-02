import { useId, useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { cn } from "@tarkov/ui";
import type { HideoutView } from "../hideout/needs.js";
import { StationPicture } from "../hideout/station-picture.js";
import { duration } from "../hideout/words.js";
import { ItemPicture } from "../lists/item-picture.js";
import { hideoutSummary, type CraftLine, type UpgradeLine } from "./hideout-summary.js";
import { Line } from "./keep-line.js";
import { Panel, PANEL_LINK, ROW } from "./panel.js";

const spokenTime = (seconds: number): string => `Takes ${duration(seconds)}`;

function Group({
  title,
  isGood = false,
  children,
}: {
  title: string;
  isGood?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="mt-2.5 first:mt-0">
      <h3 id={id} className={cn("text-sm font-semibold", isGood && "text-[var(--color-better)]")}>
        {title}
      </h3>
      <ul aria-labelledby={id}>{children}</ul>
    </div>
  );
}

const UpgradeRow = ({ line, spoken }: { line: UpgradeLine; spoken?: string }) => (
  <li>
    <Link to="/hideout" search={{ upgrade: line.upgrade.key }} className={ROW}>
      <Line
        picture={
          <StationPicture
            picture={line.upgrade.station.picture}
            className="size-10 bg-[var(--color-border)]"
          />
        }
        name={line.name}
        text={line.text}
        aside={line.aside}
        spoken={spoken}
      />
    </Link>
  </li>
);

const CraftRow = ({ line: { craft, name, text, aside } }: { line: CraftLine }) => (
  <li>
    <Link to="/hideout" search={{ craft: craft.id }} className={ROW}>
      <Line
        picture={<ItemPicture item={craft.makes.item} />}
        name={name}
        text={text}
        aside={aside}
        spoken={spokenTime(craft.seconds)}
      />
    </Link>
  </li>
);

/** What to build, craft and get next for the hideout. */
export function HomeHideout({ view, className }: { view: HideoutView; className?: string }) {
  const { ready, crafts, missing, rest, note } = useMemo(() => hideoutSummary(view), [view]);
  const hasLeft = ready.length + crafts.length > 0;
  const hasRight = missing.length > 0 || rest !== "";
  const quiet = "text-13 text-[var(--color-muted-foreground)]";
  return (
    <Panel
      title="Hideout"
      aside={
        <Link to="/hideout" className={PANEL_LINK}>
          All upgrades
        </Link>
      }
      className={className}
    >
      {note !== "" && <p className={cn("mb-2.5 last:mb-0", quiet)}>{note}</p>}
      {(hasLeft || hasRight) && (
        <div
          className={cn(
            "grid gap-x-6 gap-y-2.5",
            hasLeft &&
              hasRight &&
              "grid-cols-2 max-[73.75rem]:grid-cols-1 max-[53.75rem]:grid-cols-2 max-sm:grid-cols-1",
          )}
        >
          {hasLeft && (
            <div className="min-w-0">
              {ready.length > 0 && (
                <Group title="Ready to build" isGood>
                  {ready.map((line) => (
                    <UpgradeRow
                      key={line.upgrade.key}
                      line={line}
                      spoken={spokenTime(line.upgrade.data.seconds)}
                    />
                  ))}
                </Group>
              )}
              {crafts.length > 0 && (
                <Group title="Crafts for what you need">
                  {crafts.map((line) => (
                    <CraftRow key={line.craft.id} line={line} />
                  ))}
                </Group>
              )}
            </div>
          )}
          {hasRight && (
            <div className="min-w-0">
              {missing.length > 0 && (
                <Group title="Still missing items">
                  {missing.map((line) => (
                    <UpgradeRow key={line.upgrade.key} line={line} />
                  ))}
                </Group>
              )}
              {rest !== "" && <p className={cn("mt-1.5", quiet)}>{rest}</p>}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
