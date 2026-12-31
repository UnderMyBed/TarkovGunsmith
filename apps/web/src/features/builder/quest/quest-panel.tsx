import { useId, type Ref } from "react";
import type { WeaponSpec } from "@tarkov/ballistics";
import { useBuilderSnapshot, type BuilderSnapshot } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { listNames } from "../bench/areas.js";
import type { BenchParts } from "../bench/swap-options.js";
import { useQuestName } from "../quest-names.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { traderLabel } from "../where-to-get.js";
import { PassingBuild } from "./passing-build.js";
import {
  isDone,
  questChecks,
  questOpening,
  questReminder,
  type QuestAsk,
  type QuestCheck,
} from "./quest-check.js";

export interface QuestPanelProps {
  ref?: Ref<HTMLElement>;
  /** The quests that ask for this gun. Never empty. */
  asks: readonly QuestAsk[];
  /** The quest the player picked, by `normalizedName`; `null` until they pick one. */
  chosen: string | null;
  onChoose: (quest: string) => void;
  partTypes: BuilderSnapshot["gunsmith"]["partTypes"];
  builder: UseBuilderStateResult;
  bench: BenchParts;
  spec: WeaponSpec;
  /** Open these parts as a new build called `name`. `false` when the browser won't store it. */
  onNewBuild: (attachments: Readonly<Record<string, string>>, name: string) => boolean;
  onEscape: () => void;
}

/** Whether the build on the bench is the one a quest asks for, rule by rule. */
export function QuestPanel({
  ref,
  asks,
  chosen,
  onChoose,
  partTypes,
  builder,
  bench,
  spec,
  onNewBuild,
  onEscape,
}: QuestPanelProps) {
  const { gate, resolved, magazine } = builder;
  const questName = useQuestName();
  const weapons = useBuilderSnapshot().data?.weapons;
  const picker = useId();
  const { quest, build } =
    asks.find((a) => a.quest.normalizedName === chosen) ??
    asks.find((a) => !isDone(a.quest, gate)) ??
    asks[0]!;

  const checks = questChecks(
    build,
    {
      spec,
      partIds: new Set((resolved?.placed ?? []).map((p) => p.itemId)),
      magazine: magazine?.capacity ?? null,
    },
    partTypes,
    (id) => bench.parts.get(id)?.name ?? "A part no longer in the game",
  );
  const passed = checks.filter((c) => c.passes).length;
  const opening = questOpening(quest, gate, questName);
  const reminder = questReminder(build);
  const others = quest.builds
    .filter((b) => b !== build)
    .map((b) => `the ${weapons?.find((w) => w.id === b.weaponId)?.shortName ?? "gun it names"}`);

  return (
    // Escape is a shortcut over native controls.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      aria-label="Quest"
      // In the tab order: it scrolls, and often holds nothing else to focus.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Escape") onEscape();
      }}
      className={cn(
        "min-h-0 scroll-mt-20 rounded-[var(--radius-panel)] px-[18px] py-4 [scrollbar-width:thin] lg:scroll-mt-4 lg:overflow-y-auto",
        focusRing,
      )}
    >
      {asks.length > 1 && (
        <div className="mb-3.5">
          <label htmlFor={picker} className="text-13 text-[var(--color-muted-foreground)]">
            {asks.length} quests ask for this gun
          </label>
          <select
            id={picker}
            value={quest.normalizedName}
            onChange={(e) => onChoose(e.target.value)}
            className={cn(
              "mt-1 h-11 w-full rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-background)] px-2.5 text-sm",
              focusRing,
            )}
          >
            {asks.map((a) => (
              <option key={a.quest.normalizedName} value={a.quest.normalizedName}>
                {a.quest.name}
                {isDone(a.quest, gate) ? " (done)" : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      <h2 className="text-lg font-semibold leading-snug">{quest.name}</h2>
      <p className="mt-0.5 text-13 text-[var(--color-muted-foreground)]">
        {traderLabel(quest.trader)}’s quest.{" "}
        <span role="status">
          This build passes{" "}
          {passed === checks.length ? `all ${passed}` : `${passed} of ${checks.length}`}.
        </span>
      </p>
      <p
        className={cn(
          "mt-1 text-13",
          opening.waiting ? "text-[var(--color-worse)]" : "text-[var(--color-foreground-2)]",
        )}
      >
        {opening.text}
      </p>
      <ul aria-label="What the quest wants" className="mt-3.5">
        {checks.map((c) => (
          <Check key={c.key} check={c} />
        ))}
      </ul>
      {reminder !== null && (
        <p className="mt-3.5 text-13 text-[var(--color-foreground-2)]">
          In the game, also check its {reminder}.
        </p>
      )}
      {passed < checks.length && (
        <PassingBuild
          key={quest.normalizedName}
          build={build}
          partTypes={partTypes}
          builder={builder}
          bench={bench}
          onOpen={(attachments) => onNewBuild(attachments, quest.name)}
        />
      )}
      {others.length > 0 && (
        <p className="mt-2 text-13 text-[var(--color-foreground-2)]">
          The quest also asks for {listNames(others)}.
        </p>
      )}
    </section>
  );
}

function Check({ check }: { check: QuestCheck }) {
  const colour = check.passes ? "text-[var(--color-better)]" : "text-[var(--color-worse)]";
  return (
    <li className="flex min-h-[58px] items-center gap-3 border-t border-[var(--color-border)] py-2">
      <svg
        role="img"
        aria-label={check.passes ? "Passes" : "Fails"}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className={cn("h-4 w-4 shrink-0", colour)}
      >
        <path d={check.passes ? "M2.5 8.5 6 12l7.5-8" : "m3.5 3.5 9 9m0-9-9 9"} />
      </svg>
      <span className="min-w-0 flex-1 text-sm leading-snug">
        {check.label}
        <span className="block text-13 text-[var(--color-muted-foreground)]">{check.wanted}</span>
      </span>
      <span className={cn("shrink-0 font-mono text-sm tabular-nums", colour)}>{check.value}</span>
    </li>
  );
}
