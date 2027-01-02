import { useId, useState } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import {
  FLEA_UNLOCK_LEVEL,
  loyaltyProfile,
  readPlayerProfile,
  setPlayerProfile,
  type LoyaltyLevel,
  type SiteData,
} from "@tarkov/data";
import { Button, Card, cn, focusRing } from "@tarkov/ui";
import { LevelInput } from "../profile/level-input.js";
import { Segmented } from "../profile/segmented.js";
import { PANEL_LINK } from "./panel.js";

const TRADER_LEVELS = ([1, 2, 3, 4] as const).map((value) => ({ value, label: `LL${value}` }));

/** The first visit: the level and traders every page checks against, and what the pages do. */
export function HomeWelcome({ site }: { site: SiteData | undefined }) {
  return (
    <div className="grid grid-cols-2 items-stretch gap-4 max-[53.75rem]:grid-cols-1">
      <LevelForm />
      <Pages counts={site?.counts} />
    </div>
  );
}

/** Stores the level and traders, with the flea market as that level has it. */
function save(level: number, traders: LoyaltyLevel): void {
  setPlayerProfile({
    ...loyaltyProfile(traders, readPlayerProfile().profile),
    level,
    flea: level >= FLEA_UNLOCK_LEVEL,
  });
}

const SETTING =
  "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[var(--color-border)] py-3";

function LevelForm() {
  const [level, setLevel] = useState(1);
  const [traders, setTraders] = useState<LoyaltyLevel>(1);
  const levelId = useId();
  return (
    <Card className="p-5 max-sm:px-4 max-sm:py-3.5">
      <h1 className="text-[27px] font-bold leading-[1.15] max-sm:text-2xl max-sm:leading-[1.15]">
        Know what to do next in Tarkov
      </h1>
      <p className="my-2 text-15 text-[var(--color-foreground-2)]">
        Set your level and traders. Every page then shows what you can buy. Add your quests and
        hideout next to see what to do.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(level, traders);
        }}
      >
        <div className={SETTING}>
          <label htmlFor={levelId} className="text-15 font-semibold">
            Your level
          </label>
          <LevelInput id={levelId} level={level} onChange={setLevel} joined />
        </div>
        <div className={SETTING}>
          <div>
            <p className="text-15 font-semibold">Trader level</p>
            <p className="text-13 text-[var(--color-muted-foreground)]">
              What most of them are at. You can set each one later.
            </p>
          </div>
          <Segmented
            tone="tint"
            label="Trader level"
            options={TRADER_LEVELS}
            value={traders}
            onChange={setTraders}
            className="w-[226px] max-sm:w-full"
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
          <Button type="submit" className="h-11">
            Save
          </Button>
          <Link
            to="/profile"
            hash="tarkovtracker"
            className={cn(PANEL_LINK, "max-w-full whitespace-normal")}
          >
            Import from TarkovTracker instead
          </Link>
        </div>
      </form>
      <p className="text-13 text-[var(--color-muted-foreground)]">
        No account. It stays in this browser.
      </p>
    </Card>
  );
}

const PAGES: readonly {
  readonly to: LinkProps["to"];
  readonly title: string;
  readonly text: string;
  /** What the page holds so many of. */
  readonly holds: keyof SiteData["counts"];
}[] = [
  {
    to: "/builds",
    title: "Builds",
    text: "Build a gun part by part, or let Auto build pick.",
    holds: "guns",
  },
  {
    to: "/ammo",
    title: "Ammo",
    text: "The best round to buy for your gun, by hits to kill.",
    holds: "rounds",
  },
  {
    to: "/quests",
    title: "Quests",
    text: "What to do, take and keep on each map.",
    holds: "quests",
  },
  {
    to: "/hideout",
    title: "Hideout",
    text: "What to build, get and craft next.",
    holds: "stations",
  },
  {
    to: "/maps",
    title: "Maps",
    text: "Your quests, ways out and bosses on the map.",
    holds: "maps",
  },
];

function Pages({ counts }: { counts: SiteData["counts"] | undefined }) {
  return (
    <Card role="region" aria-label="Pages" className="px-5 py-2.5 max-sm:px-4">
      <ul>
        {PAGES.map(({ to, title, text, holds }) => (
          <li key={title}>
            <Link
              to={to}
              className={cn(
                "-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-[var(--radius)] px-2 py-[11px] hover:bg-[var(--color-divider)]",
                focusRing,
              )}
            >
              <span>
                <span className="block text-base font-semibold">{title}</span>{" "}
                <span className="block text-13 text-[var(--color-foreground-2)]">{text}</span>
              </span>{" "}
              {counts !== undefined && (
                <span className="font-mono text-13 text-[var(--color-muted-foreground)]">
                  {counts[holds]} {holds}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
