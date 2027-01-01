import type { ReactNode } from "react";
import { penetrationChance } from "@tarkov/ballistics";
import type { PriceGate } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { formatRub } from "../builder/build-price.js";
import { PartPicture } from "../builder/bench/part-picture.js";
import { needsQuestToo } from "./access.js";
import { damageText, hitsText, percentText } from "./ammo-text.js";
import type { AmmoRow } from "./evaluate.js";

/** The classes that get a column, and where a phone puts each. */
export const PLATED_CLASSES = [
  { cls: 2, area: "max-lg:[grid-area:a]" },
  { cls: 3, area: "max-lg:[grid-area:b]" },
  { cls: 4, area: "max-lg:[grid-area:c]" },
  { cls: 5, area: "max-lg:[grid-area:d]" },
  { cls: 6, area: "max-lg:[grid-area:e]" },
] as const;

/**
 * The columns every row shares. Below `lg` a row is two lines: the name, chances and hits, then
 * the rest. The picture sits in the left padding.
 */
export const ROW_GRID = cn(
  "relative grid items-center border-l-2 border-l-transparent",
  "gap-x-[5px] pl-[63px] pr-4 grid-cols-[minmax(96px,1fr)_62px_repeat(5,58px)_62px_36px_minmax(236px,1.35fr)]",
  "xl:max-[87.5rem]:gap-x-1 xl:max-[87.5rem]:pl-[56px] xl:max-[87.5rem]:pr-2.5 xl:max-[87.5rem]:grid-cols-[minmax(76px,1fr)_50px_repeat(5,48px)_54px_32px_minmax(222px,1.2fr)]",
  "max-lg:gap-x-[3px] max-lg:pl-[54px] max-lg:pr-2.5 max-lg:grid-cols-[minmax(0,1fr)_repeat(5,minmax(34px,58px))_52px]",
  "max-sm:pl-[49px] max-sm:grid-cols-[minmax(86px,1fr)_repeat(5,minmax(0,32px))_46px]",
);

/** From "won't" to "will", with what is written on it always legible. */
const SHADES = [
  [0.01, "bg-[var(--color-muted)] text-[var(--color-muted-foreground)]"],
  [0.2, "bg-[var(--color-chance-1)]"],
  [0.4, "bg-[var(--color-chance-2)]"],
  [0.8, "bg-[var(--color-chance-3)] text-[var(--color-chance-foreground)]"],
  [Infinity, "bg-[var(--color-better)] text-[var(--color-chance-foreground)]"],
] as const;

export const rowButtonId = (roundId: string) => `round-${roundId}`;

/** One round. The whole row presses its button, and its details can open under it. */
export function RoundRow({
  row,
  gate,
  condition,
  caliber,
  isOpen,
  inline,
  onPress,
  children,
}: {
  row: AmmoRow;
  gate: PriceGate;
  condition: number;
  /** As shown, in a table of more than one caliber. */
  caliber: string | null;
  isOpen: boolean;
  /** Whether details open under the row, which then says if they are. */
  inline: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { round, kill, access } = row;
  const detailsId = `details-${round.id}`;
  return (
    <>
      <div
        role="row"
        className={cn(
          ROW_GRID,
          "min-h-[49px] border-t border-t-[var(--color-border)] py-[5px] xl:max-[87.5rem]:min-h-[47px] max-lg:py-2 max-lg:[grid-template-areas:'n_a_b_c_d_e_k'_'s_s_s_s_s_s_s']",
          "has-[button:focus-visible]:outline-2 has-[button:focus-visible]:-outline-offset-2 has-[button:focus-visible]:outline-[var(--color-ring)]",
          isOpen
            ? "border-l-[var(--color-primary)] bg-[var(--color-selected)]"
            : "hover:bg-[var(--color-divider)]",
        )}
      >
        <div
          role="rowheader"
          className="text-left text-sm font-semibold leading-tight max-lg:text-13 max-lg:[grid-area:n]"
        >
          <PartPicture
            itemId={round.id}
            className="absolute left-3.5 top-1/2 h-[38px] w-[38px] -translate-y-1/2 p-1 xl:max-[87.5rem]:left-2.5 xl:max-[87.5rem]:h-[36px] xl:max-[87.5rem]:w-[36px] max-lg:left-2 max-sm:h-[34px] max-sm:w-[34px]"
          />
          <button
            id={rowButtonId(round.id)}
            type="button"
            aria-pressed={inline ? undefined : isOpen}
            aria-expanded={inline ? isOpen : undefined}
            aria-controls={inline && isOpen ? detailsId : undefined}
            onClick={onPress}
            className="text-left after:absolute after:inset-0 after:content-[''] outline-none"
          >
            {round.shortName}
          </button>
          {caliber !== null && (
            <span className="block text-12 font-normal text-[var(--color-muted-foreground)]">
              {caliber}
            </span>
          )}
        </div>
        <div
          role="cell"
          className="text-center font-mono text-lg font-medium max-lg:text-right max-lg:text-[17px] max-lg:[grid-area:k]"
        >
          {hitsText(row)}
        </div>
        {PLATED_CLASSES.map(({ cls, area }) => (
          <div key={cls} role="cell" className={area}>
            {kill === null ? (
              <Chance shade={SHADES[0][1]}>–</Chance>
            ) : (
              <ChanceAgainst cls={cls} penetration={round.penetration} condition={condition} />
            )}
          </div>
        ))}
        <div role="cell" className="text-right font-mono max-lg:hidden">
          {damageText(round)}
        </div>
        <div role="cell" className="text-right font-mono max-lg:hidden">
          {round.penetration}
        </div>
        <div
          role="cell"
          className="flex items-baseline justify-between gap-2.5 pl-3.5 leading-[1.3] max-lg:pl-0 max-lg:pt-1 max-lg:text-12 max-lg:[grid-area:s]"
        >
          <span className="min-w-0 max-lg:flex-1">
            <span
              className={cn(
                access.status === "locked"
                  ? "text-[var(--color-worse)]"
                  : access.status !== "buyable" && "text-[var(--color-muted-foreground)]",
              )}
            >
              {access.text}
            </span>
            {access.status !== "craft" && needsQuestToo(access, gate) && (
              <span className="text-[var(--color-muted-foreground)]"> quest</span>
            )}
          </span>
          <span className="whitespace-nowrap text-[var(--color-muted-foreground)] lg:hidden">
            {damageText(round)} dmg, {round.penetration} pen
          </span>
          {access.priceRUB !== null && (
            <span className="whitespace-nowrap font-mono text-[var(--color-muted-foreground)]">
              {formatRub(access.priceRUB)}
            </span>
          )}
        </div>
      </div>
      {children !== null && (
        <div role="row" id={detailsId}>
          <div
            role="cell"
            aria-colspan={10}
            className="border-t border-[var(--color-border)] bg-[var(--color-muted)] px-4 pb-[18px] pt-0.5"
          >
            <div className="max-w-[560px]">{children}</div>
          </div>
        </div>
      )}
    </>
  );
}

function ChanceAgainst({
  cls,
  penetration,
  condition,
}: {
  cls: number;
  penetration: number;
  condition: number;
}) {
  const chance = penetrationChance(penetration, cls, condition * 100, 100);
  const shade = SHADES.find(([below]) => chance < below)?.[1] ?? "";
  return <Chance shade={shade}>{percentText(chance)}</Chance>;
}

function Chance({ shade, children }: { shade: string; children: string }) {
  return (
    <span
      className={cn(
        "grid h-8 place-items-center rounded-[var(--radius)] font-mono text-12 max-lg:h-7 max-lg:text-11",
        shade,
      )}
    >
      {children}
    </span>
  );
}
