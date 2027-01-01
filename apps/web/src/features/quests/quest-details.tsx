import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { Quest, QuestStep } from "@tarkov/data";
import { Button, cn, focusRing } from "@tarkov/ui";
import { TraderPicture } from "../profile/trader-picture.js";
import type { DetailItem, DetailStep, QuestAct, QuestDetails } from "./details.js";
import { ItemPicture } from "./item-picture.js";
import { QuestNeeds } from "./quest-needs.js";
import { QuestStepItem } from "./quest-step.js";

const LINK =
  "inline-flex min-h-11 items-center rounded-[var(--radius)] text-[var(--color-primary-text)] underline underline-offset-2";

/** Everything about one quest, and what the player can do with it. */
export function QuestDetailsPanel({
  quest,
  details,
  inline,
  onAct,
  onCount,
  onOpen,
}: {
  quest: Quest;
  details: QuestDetails;
  /** Under the quest's row, which has its name and its trader's face already. */
  inline: boolean;
  onAct: (act: QuestAct) => void;
  onCount: (step: QuestStep, next: (count: number) => number, pressed: Element) => void;
  onOpen: (quest: Quest) => void;
}) {
  const { main, other } = details;
  return (
    <>
      <div className="flex items-center gap-3">
        {!inline && (
          <TraderPicture
            key={quest.trader}
            trader={quest.trader}
            className="size-[52px] max-sm:size-[52px]"
          />
        )}
        <div className="min-w-0">
          {!inline && <h2 className="text-20 font-semibold leading-[1.2]">{quest.name}</h2>}
          <p className="text-[var(--color-muted-foreground)]">{details.about}</p>
        </div>
      </div>
      <div className={cn("flex gap-2", inline ? "mt-2.5" : "mt-3.5")}>
        {[main, ...(other ? [{ ...other, isPrimary: false }] : [])].map(
          ({ label, act, isPrimary }) => (
            <Button
              key={act}
              variant={isPrimary ? "default" : "secondary"}
              className="h-11 flex-1 px-2 text-15 font-semibold"
              onClick={() => onAct(act)}
            >
              {label}
            </Button>
          ),
        )}
      </div>
      <QuestNeeds needs={details.needs} onOpen={onOpen} />
      {details.steps.length > 0 && (
        <Section title="What to do">
          <ul>
            {details.steps.map((step) => (
              <QuestStepItem key={step.step.ids.join()} {...step} onCount={onCount}>
                {step.isBuild && <BuildLink step={step} />}
              </QuestStepItem>
            ))}
          </ul>
        </Section>
      )}
      {details.fails !== "" && (
        <p className="mt-2 text-13 text-[var(--color-worse)]">{details.fails}</p>
      )}
      <Items title="What you’re given to start" items={details.given} />
      {(details.rewards !== "" || details.rewardItems.length > 0) && (
        <Section title="What you get">
          {details.rewards !== "" && (
            <p className="text-[var(--color-foreground-2)]">{details.rewards}</p>
          )}
          <ItemList items={details.rewardItems} />
        </Section>
      )}
      <Items title="What it unlocks" items={details.unlocks} />
      {details.leadsTo.length > 0 && (
        <Section title="Quests it leads to">
          <ul className="flex flex-wrap gap-x-3.5">
            {details.leadsTo.map((next) => (
              <li key={next.slug}>
                <button
                  type="button"
                  onClick={() => onOpen(next)}
                  className={cn(
                    "min-h-8 rounded-[var(--radius)] text-left text-[var(--color-primary-text)] hover:underline max-[62.5rem]:min-h-11",
                    focusRing,
                  )}
                >
                  {next.name}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {details.wiki !== "" && (
        <p className="mt-1.5">
          <a
            href={`https://escapefromtarkov.fandom.com/wiki/${details.wiki}`}
            target="_blank"
            rel="noreferrer"
            className={cn(LINK, focusRing)}
          >
            Full guide on the wiki
          </a>
        </p>
      )}
    </>
  );
}

const BuildLink = ({ step }: { step: DetailStep }) => (
  <Link to="/builds" aria-label={`Find a build: ${step.title}`} className={cn(LINK, focusRing)}>
    Find a build
  </Link>
);

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h3 className="mb-1.5 mt-[18px] text-sm font-semibold leading-[1.45]">{title}</h3>
      {children}
    </>
  );
}

const Items = ({ title, items }: { title: string; items: readonly DetailItem[] }) =>
  items.length === 0 ? null : (
    <Section title={title}>
      <ItemList items={items} />
    </Section>
  );

const ItemList = ({ items }: { items: readonly DetailItem[] }) => (
  <ul>
    {items.map(({ item, name, text }, i) => (
      // The same item can be listed twice, once for each way to get it.
      <li key={i} className="flex items-center gap-2.5 py-1 text-sm">
        <ItemPicture item={item} className="h-8 w-8" />
        <span className="min-w-0 flex-1 leading-[1.3]">{name}</span>{" "}
        <span
          className={cn(
            "text-13 text-[var(--color-muted-foreground)]",
            text.startsWith("×") && "font-mono",
          )}
        >
          {text}
        </span>
      </li>
    ))}
  </ul>
);
