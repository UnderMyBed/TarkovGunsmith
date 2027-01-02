import { useId, useState } from "react";
import {
  loyaltyProfile,
  readPlayerProfile,
  readQuestProgress,
  setPlayerProfile,
  setQuestProgress,
  useBuilderSnapshot,
  useHideoutLog,
  usePlayerProfile,
  useQuestProgress,
  type LoyaltyLevel,
  type PlayerProfile,
} from "@tarkov/data";
import { Button, Input } from "@tarkov/ui";
import { traderLabel } from "../builder/where-to-get.js";
import { dataDate } from "../nav/data-date.js";
import { PAGE } from "../nav/page.js";
import { BackupCard } from "./backup-card.js";
import { levelsText } from "./backup-text.js";
import { NotSavedNotice } from "./not-saved-notice.js";
import { Panel, Setting } from "./panel.js";
import { QuestList } from "./quest-list.js";
import { Segmented } from "./segmented.js";
import { TarkovTrackerCard } from "./tarkovtracker-card.js";
import { TraderPicture } from "./trader-picture.js";
import { useKeptFocus } from "./use-kept-focus.js";

type Trader = keyof PlayerProfile["traders"];
const TRADERS: readonly Trader[] = [
  "prapor",
  "therapist",
  "skier",
  "peacekeeper",
  "mechanic",
  "ragman",
  "jaeger",
];

const LEVELS: readonly LoyaltyLevel[] = [1, 2, 3, 4];
const LEVEL_OPTIONS = LEVELS.map((value) => ({ value, label: `LL${value}` }));
const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;
const FACTIONS = [
  { value: "USEC", label: "USEC" },
  { value: "BEAR", label: "BEAR" },
  { value: "none", label: "Not set" },
] as const;

/** Changes the profile as it is stored now: another tab may have changed the rest of it. */
const set = (change: Partial<PlayerProfile>) =>
  setPlayerProfile({ ...readPlayerProfile().profile, ...change });

/** `/profile`: what the player has reached, which every page checks a build against. */
export function ProfilePage() {
  const { profile, hasProfile } = usePlayerProfile();
  const { progress } = useQuestProgress();
  const { log: hideout, hasLog: hasHideout } = useHideoutLog();
  const dataAsOf = useBuilderSnapshot().data?.dataAsOf;
  const settings = useKeptFocus<HTMLDivElement>(String(hasProfile));
  return (
    <div className={PAGE}>
      <div>
        <h1 className="text-[27px] font-bold leading-[1.15]">Your profile</h1>
        <p className="mt-1 text-sm text-[var(--color-foreground-2)]">
          Every page uses this to show what you can buy. It stays on this device.
        </p>
      </div>
      <NotSavedNotice />
      {!hasProfile && (
        <section
          aria-label="Quick start"
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[var(--radius-panel)] bg-[var(--color-selected)] px-4 py-3 text-sm"
        >
          <p className="min-w-0 flex-[1_1_18rem]">
            You haven&apos;t set anything yet, so everything counts as unlocked. Start with every
            trader at one level, then change what&apos;s different.
          </p>
          <div className="flex flex-wrap gap-2">
            {LEVELS.map((ll) => (
              <Button
                key={ll}
                variant="secondary"
                className="h-11"
                aria-label={`Every trader at LL${ll}`}
                onClick={() => setPlayerProfile(loyaltyProfile(ll, readPlayerProfile().profile))}
              >
                LL{ll}
              </Button>
            ))}
          </div>
        </section>
      )}
      <div
        ref={settings}
        tabIndex={-1}
        role="group"
        aria-label="Your settings"
        className="grid items-start gap-5 outline-none lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
      >
        <Panel title="Traders">
          {TRADERS.map((trader) => (
            <Setting
              key={trader}
              label={
                <span className="flex items-center gap-2 font-semibold sm:gap-4">
                  <TraderPicture trader={trader} />
                  {traderLabel(trader)}
                </span>
              }
            >
              <Segmented
                label={`${traderLabel(trader)}'s level`}
                options={LEVEL_OPTIONS}
                value={hasProfile ? (profile.traders[trader] as LoyaltyLevel) : null}
                onChange={(level) =>
                  set({ traders: { ...readPlayerProfile().profile.traders, [trader]: level } })
                }
              />
            </Setting>
          ))}
        </Panel>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="You">
            <LevelSetting level={profile.level} onChange={(level) => set({ level })} />
            <Setting label="Faction" note="Some quests are only for one side.">
              <Segmented
                label="Faction"
                options={FACTIONS}
                value={progress.faction ?? "none"}
                onChange={(faction) =>
                  setQuestProgress({
                    ...readQuestProgress().progress,
                    faction: faction === "none" ? null : faction,
                  })
                }
              />
            </Setting>
            <Setting
              label="Use the flea market"
              note={profile.flea ? "Items that need a higher level stay locked." : undefined}
            >
              <Segmented
                label="Use the flea market"
                options={YES_NO}
                value={hasProfile ? (profile.flea ? "yes" : "no") : null}
                onChange={(answer) => set({ flea: answer === "yes" })}
              />
            </Setting>
            <Setting
              label="Check quests"
              note={
                profile.mode === "advanced"
                  ? "Offers behind a quest stay locked until you tick the quest below."
                  : "Offers behind a quest count as open at the trader’s level, and say which quest."
              }
            >
              <Segmented
                label="Check quests"
                options={YES_NO}
                value={hasProfile ? (profile.mode === "advanced" ? "yes" : "no") : null}
                onChange={(answer) => set({ mode: answer === "yes" ? "advanced" : "basic" })}
              />
            </Setting>
            <Setting label="Hideout">
              {/* A plain link until the route tree has the page. */}
              <a
                href="/hideout"
                className="text-sm text-[var(--color-primary-text)] underline underline-offset-2 max-sm:-my-3 max-sm:py-3"
              >
                {hasHideout ? levelsText(hideout) : "Set your station levels"}
              </a>
            </Setting>
          </Panel>
          <TarkovTrackerCard />
          <BackupCard />
        </div>
      </div>
      {profile.mode === "advanced" && <QuestList />}
      {dataAsOf !== undefined && (
        <footer className="text-13 text-[var(--color-muted-foreground)]">
          Data from tarkov.dev, {dataDate(dataAsOf)}.
        </footer>
      )}
    </div>
  );
}

const MAX_LEVEL = 99;
const inRange = (level: number) => Math.min(MAX_LEVEL, Math.max(1, level));

function LevelSetting({ level, onChange }: { level: number; onChange: (level: number) => void }) {
  const id = useId();
  /** What is typed, while it is being typed: blank or not a number leaves the level as it was. */
  const [typed, setTyped] = useState<string | null>(null);
  const step = "h-11 w-11 px-0 text-lg";
  return (
    <Setting label={<label htmlFor={id}>Level</label>}>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          className={step}
          aria-label="One level down"
          disabled={level <= 1}
          onClick={() => onChange(inRange(level - 1))}
        >
          −
        </Button>
        <Input
          id={id}
          inputMode="numeric"
          value={typed ?? String(level)}
          onChange={(e) => {
            setTyped(e.target.value);
            const next = Number.parseInt(e.target.value, 10);
            if (!Number.isNaN(next)) onChange(inRange(next));
          }}
          onBlur={() => setTyped(null)}
          className="h-11 w-16 text-center text-lg"
        />
        <Button
          variant="secondary"
          className={step}
          aria-label="One level up"
          disabled={level >= MAX_LEVEL}
          onClick={() => onChange(inRange(level + 1))}
        >
          +
        </Button>
      </div>
    </Setting>
  );
}
