import { Link } from "@tanstack/react-router";
import type { Quest, QuestStep } from "@tarkov/data";
import { Button, cn } from "@tarkov/ui";
import { DETAIL_LINK, Section, TextButton } from "../lists/details.js";
import { ItemPicture } from "../lists/item-picture.js";
import { onSinglePress } from "../lists/single-press.js";
import { TraderPicture } from "../profile/trader-picture.js";
import type { DetailItem, DetailStep, QuestAct, QuestDetails } from "./details.js";

import { QuestNeeds } from "./quest-needs.js";
import { QuestStepItem } from "./quest-step.js";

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
  onAct: (act: QuestAct, pressed: Element) => void;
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
              onClick={onSinglePress((button) => onAct(act, button))}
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
                <TextButton onPress={() => onOpen(next)}>{next.name}</TextButton>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {details.wiki !== "" && (
        <p className="mt-1.5">
          <a href={details.wiki} target="_blank" rel="noreferrer" className={DETAIL_LINK}>
            Full guide on the wiki
          </a>
        </p>
      )}
    </>
  );
}

const BuildLink = ({ step }: { step: DetailStep }) => (
  <Link to="/builds" aria-label={`Find a build: ${step.title}`} className={DETAIL_LINK}>
    Find a build
  </Link>
);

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
