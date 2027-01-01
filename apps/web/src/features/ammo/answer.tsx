import type { PriceGate } from "@tarkov/data";
import { Card, cn, focusRing } from "@tarkov/ui";
import { PartPicture } from "../builder/bench/part-picture.js";
import { needsQuestToo, questToDo } from "./access.js";
import { betterText, costText, hitsText } from "./ammo-text.js";
import { hitUnit, type AmmoRow } from "./evaluate.js";
import type { AmmoBoardState } from "./use-ammo-board.js";

const DIM = "text-[var(--color-muted-foreground)]";

/** The best round the player can buy now, and what is better than it. */
export function Answer({
  answer,
  caliber,
  gate,
  hasProfile,
  onOpen,
}: {
  answer: NonNullable<AmmoBoardState["answer"]>;
  /** As shown: "5.56x45". */
  caliber: string;
  gate: PriceGate;
  hasProfile: boolean;
  onOpen: (roundId: string) => void;
}) {
  const { best, steps, better } = answer;
  const isTrades = steps.length > 0 && steps.every((row) => row.access.status === "buyable");
  let title = "Work toward";
  if (better.length === 0) title = "Nothing better";
  else if (!hasProfile) title = "Better, if you can get it";
  else if (isTrades) title = "Better, for a trade";
  return (
    <div className="grid gap-4 max-lg:gap-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      {best ? (
        <BestBuy row={best} gate={gate} hasProfile={hasProfile} onOpen={onOpen} />
      ) : (
        <Card className="px-4 py-[13px] text-13 max-sm:px-3">
          <h2 className={DIM}>{hasProfile ? "Best you can buy now" : "Best a trader sells"}</h2>
          <p className="text-sm">
            Nothing. No trader sells {caliber}
            {hasProfile && " at your levels"}.
          </p>
        </Card>
      )}
      <Card className="px-4 pb-3 pt-[11px] text-13 max-sm:px-3">
        <h2 className={DIM}>{title}</h2>
        {steps.length === 0 ? (
          <p className="mt-0.5">{betterText(best, better, caliber)}</p>
        ) : (
          <ul
            className={cn(
              "mt-[5px] grid gap-2",
              steps.length === 2 && "sm:grid-cols-2",
              steps.length === 3 && "sm:grid-cols-3",
            )}
          >
            {steps.map((row) => (
              <li key={row.round.id}>
                <Step row={row} gate={gate} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function BestBuy({
  row,
  gate,
  hasProfile,
  onOpen,
}: {
  row: AmmoRow;
  gate: PriceGate;
  hasProfile: boolean;
  onOpen: (roundId: string) => void;
}) {
  const { round, access } = row;
  const quest = access.source && questToDo(access.source, gate);
  return (
    <button
      type="button"
      onClick={() => onOpen(round.id)}
      className={cn(
        "grid w-full grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3.5 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-[13px] text-left text-13 hover:border-[var(--color-border-strong)] max-sm:grid-cols-[44px_minmax(0,1fr)_auto] max-sm:px-3 max-sm:py-2.5",
        focusRing,
      )}
    >
      <PartPicture itemId={round.id} className="aspect-square w-full p-1" />
      <span className="min-w-0">
        <span className={cn("block", DIM)}>
          {hasProfile ? "Best you can buy now" : "Best a trader sells"}
        </span>{" "}
        <span className="block text-[17px] font-semibold leading-[1.45]">{round.shortName}</span>{" "}
        <span className="block">
          {[access.text + (quest ? ` after “${quest}”` : ""), costText(access)]
            .filter(Boolean)
            .join(", ")}
        </span>
      </span>{" "}
      <span className="text-right">
        <span className="block font-mono text-[26px] font-medium leading-[1.1]">
          {hitsText(row)}
        </span>{" "}
        <span className={cn("block text-12", DIM)}>
          {hitUnit(round, row.kill?.hitsToKill ?? null)} to kill
        </span>
      </span>
    </button>
  );
}

function Step({
  row,
  gate,
  onOpen,
}: {
  row: AmmoRow;
  gate: PriceGate;
  onOpen: (roundId: string) => void;
}) {
  const { round, access } = row;
  return (
    <button
      type="button"
      onClick={() => onOpen(round.id)}
      className={cn(
        "flex h-full min-h-[50px] w-full items-center gap-3 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1.5 text-left hover:border-[var(--color-border-strong)]",
        focusRing,
      )}
    >
      <span className="min-w-7 text-center font-mono text-[22px] font-medium leading-[1.1]">
        {hitsText(row)}{" "}
        <span className="sr-only">{hitUnit(round, row.kill?.hitsToKill ?? null)} to kill,</span>
      </span>{" "}
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-[1.3]">{round.shortName}</span>{" "}
        <span
          className={cn(
            "block text-12 leading-[1.3]",
            access.status === "locked" ? "text-[var(--color-worse)]" : DIM,
          )}
        >
          {access.text}
          {needsQuestToo(access, gate) && ", quest"}
        </span>
      </span>
    </button>
  );
}
