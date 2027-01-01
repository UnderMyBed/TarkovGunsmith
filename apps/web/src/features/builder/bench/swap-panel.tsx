import { useMemo, type ReactNode, type Ref } from "react";
import type { ItemAvailability, SlotNode } from "@tarkov/data";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { useQuestName } from "../quest-names.js";
import { listNames, parentPath } from "./areas.js";
import { PartPicture } from "./part-picture.js";
import { signed } from "./parts-board.js";
import {
  SWAP_SORTS,
  arrangeOptions,
  describeOptions,
  swapOptions,
  type BenchParts,
  type SwapFilter,
  type SwapOption,
  type SwapSort,
} from "./swap-options.js";
import { buyLine } from "./where-to-buy.js";

const SORT_LABELS: Record<SwapSort, string> = {
  recoil: "Best recoil",
  ergonomics: "Best ergo",
  price: "Cheapest",
  keeps: "Keeps most parts",
};

export interface SwapPanelProps {
  ref?: Ref<HTMLElement>;
  bench: BenchParts;
  attachments: Readonly<Record<string, string>>;
  slot: SlotNode;
  /** What the slot is called. */
  name: string;
  availabilityOf: (itemId: string) => ItemAvailability;
  /** Whether the build's price covers the fitted part, bought alone or with the gun. */
  fittedPaid: boolean;
  filter: SwapFilter;
  onFilter: (next: Partial<SwapFilter>) => void;
  onFit: (itemId: string) => void;
  onTakeOff: () => void;
  /** Whether Auto build leaves the fitted part alone. */
  locked: boolean;
  onToggleLock: () => void;
  onEscape: () => void;
  /** The question a swap raised, over the list. */
  question: ReactNode;
}

/** Everything that fits the selected slot, with what each does to the whole build. */
export function SwapPanel({
  ref,
  bench,
  attachments,
  slot,
  name,
  availabilityOf,
  fittedPaid,
  filter,
  onFilter,
  onFit,
  onTakeOff,
  locked,
  onToggleLock,
  onEscape,
  question,
}: SwapPanelProps) {
  const options = useMemo(
    () => swapOptions(bench, attachments, slot, availabilityOf),
    [bench, attachments, slot, availabilityOf],
  );
  const shown = useMemo(() => arrangeOptions(options, filter), [options, filter]);
  const nameOf = (id: string | undefined): string =>
    id === undefined ? "" : (bench.parts.get(id)?.shortName ?? id);
  const fitted = attachments[slot.path];
  const parent = parentPath(slot.path);
  const on = parent === null ? "" : `, on the ${nameOf(attachments[parent])}`;
  return (
    // Escape is a shortcut over native controls.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      aria-label={`${name}: parts that fit`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onEscape();
      }}
      className={cn(
        // Scrolled to on one column, it leaves the All parts switch above it in view.
        "flex min-h-0 scroll-mt-20 flex-col lg:scroll-mt-4 rounded-[var(--radius-panel)]",
        focusRing,
      )}
    >
      <div className="grid shrink-0 gap-2.5 px-[18px] pb-3 pt-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight">{name}</h2>
            <p className="text-13 text-[var(--color-muted-foreground)]">
              {fitted === undefined ? "Nothing fitted" : `Fitted: ${nameOf(fitted)}`}
              {on}
            </p>
          </div>
          {fitted !== undefined && (
            <div className="flex shrink-0 gap-1.5">
              <Button
                variant="secondary"
                className={cn(
                  "px-3 text-13 max-lg:h-11",
                  locked && "border-[var(--color-primary)] bg-[var(--color-selected)]",
                )}
                aria-pressed={locked}
                aria-label={`Lock ${nameOf(fitted)}`}
                title={locked ? "Auto build leaves this alone" : "Auto build may change this"}
                onClick={onToggleLock}
              >
                {locked ? "Locked" : "Lock"}
              </Button>
              <Button variant="secondary" className="px-3 text-13 max-lg:h-11" onClick={onTakeOff}>
                Take off
              </Button>
            </div>
          )}
        </div>
        {question}
        <Input
          type="search"
          aria-label="Search parts for this slot"
          placeholder={`Search ${options.length} ${options.length === 1 ? "part" : "parts"}`}
          value={filter.search}
          onChange={(e) => onFilter({ search: e.target.value })}
          className="h-11"
        />
        <div className="flex flex-wrap gap-1.5">
          <div role="group" aria-label="Sort by" className="contents">
            {SWAP_SORTS.map((sort) => (
              <Chip
                key={sort}
                on={filter.sort === sort}
                onClick={() => onFilter({ sort })}
                label={SORT_LABELS[sort]}
              />
            ))}
          </div>
          <Chip
            on={filter.buyable}
            onClick={() => onFilter({ buyable: !filter.buyable })}
            label="Can buy now"
          />
        </div>
        <p className="text-13 text-[var(--color-muted-foreground)]">{describeOptions(options)}</p>
      </div>
      <ul
        aria-label={`${name} options`}
        className="min-h-0 [scrollbar-width:thin] lg:overflow-y-auto"
      >
        {shown.map((option) => (
          <Option
            key={option.itemId}
            option={option}
            // Nobody sells it to this player, yet the build has it paid for.
            withGun={option.fitted && fittedPaid && !option.availability.available}
            nameOf={nameOf}
            onFit={onFit}
          />
        ))}
        {shown.length === (fitted === undefined ? 0 : 1) && options.length > shown.length && (
          <li className="border-t border-[var(--color-border)] px-[18px] py-4 text-sm text-[var(--color-muted-foreground)]">
            {filter.search.trim() === ""
              ? "You can't buy any other part for this slot yet."
              : "No other part matches."}{" "}
            <button
              type="button"
              className={cn("underline underline-offset-2", focusRing)}
              onClick={() => onFilter({ search: "", buyable: false })}
            >
              Show all
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

function Chip({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "min-h-9 rounded-[var(--radius)] border px-2.5 text-13 max-lg:min-h-11",
        on
          ? "border-[var(--color-primary)] bg-[var(--color-selected)]"
          : "border-[var(--color-border-strong)] bg-[var(--color-background)] hover:border-[var(--color-primary)]",
        focusRing,
      )}
    >
      {label}
    </button>
  );
}

function Option({
  option,
  withGun,
  nameOf,
  onFit,
}: {
  option: SwapOption;
  /** It is fitted, and comes with the gun. */
  withGun: boolean;
  nameOf: (itemId: string) => string;
  onFit: (itemId: string) => void;
}) {
  const questName = useQuestName();
  const { itemId, part, availability, fitted, effect } = option;
  const lost = effect?.lost ?? [];
  const warnings = [
    option.needsSight && !fitted ? "Mount only, needs a sight" : null,
    lost.length > 2
      ? `Takes off ${lost.length} other parts`
      : lost.length > 0
        ? `Takes off ${listNames(lost.map((p) => nameOf(p.itemId)))}`
        : null,
    option.blockedBy === null ? null : `Clashes with the ${nameOf(option.blockedBy)} it sits on`,
  ].filter((w) => w !== null);
  return (
    <li
      data-item-id={itemId}
      className={cn(
        "flex items-center gap-2.5 border-t border-[var(--color-border)] py-[7px] pl-[18px] pr-3 [contain-intrinsic-size:auto_72px] [content-visibility:auto]",
        fitted && "bg-[var(--color-selected)]",
      )}
    >
      <PartPicture itemId={itemId} className="h-12 w-12" />
      <div className="min-w-0 flex-1 text-13 leading-snug">
        <p className="text-sm leading-tight">{part.name}</p>
        <p
          className={
            availability.available || withGun
              ? "text-[var(--color-muted-foreground)]"
              : "text-[var(--color-worse)]"
          }
        >
          {withGun ? "Comes with the gun" : buyLine(availability, questName)}
        </p>
        {warnings.length > 0 && <p className="text-[var(--color-worse)]">{warnings.join(". ")}</p>}
      </div>
      {fitted ? (
        <span className="w-[50px] shrink-0 text-center text-13 text-[var(--color-primary-text)]">
          Fitted
        </span>
      ) : (
        <>
          {effect !== null && (
            <div className="shrink-0 whitespace-nowrap text-right font-mono text-12 leading-[1.45] tabular-nums">
              <Change value={effect.ergonomics} unit="ergo" />
              <Change value={effect.recoil} unit="recoil" lowerIsBetter />
            </div>
          )}
          <Button
            variant="secondary"
            className="h-11 w-[50px] shrink-0 bg-[var(--color-background)] px-0"
            aria-label={`Fit ${part.name}`}
            disabled={effect === null}
            onClick={() => onFit(itemId)}
          >
            Fit
          </Button>
        </>
      )}
    </li>
  );
}

function Change({
  value,
  unit,
  lowerIsBetter = false,
}: {
  value: number;
  unit: string;
  lowerIsBetter?: boolean;
}) {
  const text = signed(value, 1);
  const better = lowerIsBetter ? value < 0 : value > 0;
  return (
    <div
      className={
        text === null
          ? "text-[var(--color-muted-foreground)]"
          : better
            ? "text-[var(--color-better)]"
            : "text-[var(--color-worse)]"
      }
    >
      {text ?? "0"} {unit}
      {text !== null && <span className="sr-only"> ({better ? "better" : "worse"})</span>}
    </div>
  );
}
