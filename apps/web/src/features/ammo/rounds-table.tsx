import { useId, type ReactNode } from "react";
import { Button, Card, cn, focusRing } from "@tarkov/ui";
import { caliberName } from "../builds/calibers.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { RoundRow } from "./round-row.js";
import { SELECT } from "./select.js";
import type { RoundSort } from "./sort.js";
import { TableHead } from "./table-head.js";
import { ALL_CALIBERS, type AmmoBoardState } from "./use-ammo-board.js";

const SORTS: readonly { value: RoundSort; label: string }[] = [
  { value: "kill", label: "Hits to kill" },
  { value: "damage", label: "Damage" },
  { value: "penetration", label: "Penetration" },
  { value: "buy", label: "What I can buy, price" },
];

const count = (n: number) => `${n} ${n === 1 ? "round" : "rounds"}`;

/** Every round of the caliber, or that a search finds. */
export function RoundsTable({
  board,
  details,
  onShowAll,
}: {
  board: AmmoBoardState;
  /** The open round's details, when they go under its row. */
  details: ReactNode;
  onShowAll: () => void;
}) {
  const title = useId();
  const { list, hidden, shown, query, caliber, sort, hasProfile, onlyBuyable, open } = board;
  // "Show them" goes away with what it shows.
  const heading = useKeptFocus<HTMLHeadingElement>(String(onlyBuyable));
  const where = caliber === ALL_CALIBERS ? "" : ` in ${caliberName(caliber)}`;
  const isMixed = query !== "" || caliber === ALL_CALIBERS;
  return (
    <Card role="region" aria-labelledby={title} className="min-w-0 overflow-clip">
      <div className="flex items-center justify-between gap-x-5 gap-y-2.5 px-4 py-3 max-sm:flex-wrap max-sm:px-3 max-sm:py-2">
        <div className="min-w-0">
          <h2
            id={title}
            ref={heading}
            tabIndex={-1}
            className="break-words text-15 font-semibold focus:outline-none"
          >
            {query !== ""
              ? `${count(list.length)} matching “${query}”`
              : `${hidden > 0 ? `${list.length} of ` : ""}${count(list.length + hidden)}${where}`}
          </h2>
          <p className="text-13 text-[var(--color-muted-foreground)]">
            Blue cells: % chance a first hit gets through armor of that class.
            {list.some((row) => row.round.projectiles > 1) &&
              " “To kill” counts every pellet hitting."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={onlyBuyable}
          onClick={() => board.setOnlyBuyable(!onlyBuyable)}
          className={cn(
            "flex h-8 shrink-0 items-center gap-2.5 rounded-[var(--radius)] text-13 max-lg:h-11 max-sm:w-full max-sm:justify-between",
            focusRing,
          )}
        >
          {hasProfile ? "Only ones I can buy" : "Only ones traders sell"}
          <span
            aria-hidden
            className={cn(
              "h-[22px] w-[38px] rounded-full p-[3px] transition-colors",
              onlyBuyable ? "bg-[var(--color-primary)]" : "bg-[var(--color-border-strong)]",
            )}
          >
            <span
              className={cn(
                "block h-4 w-4 rounded-full transition-transform",
                onlyBuyable
                  ? "translate-x-4 bg-[var(--color-primary-foreground)]"
                  : "bg-[var(--color-foreground-2)]",
              )}
            />
          </span>
        </button>
      </div>
      <label className="flex items-center gap-2.5 px-3 pb-2.5 text-13 text-[var(--color-muted-foreground)] lg:hidden">
        Sort by
        <select
          value={sort}
          onChange={(e) => {
            const next = SORTS.find((s) => s.value === e.target.value);
            if (next) board.setSort(next.value);
          }}
          className={cn(SELECT, "flex-1")}
        >
          {SORTS.map(({ value, label }) => (
            <option key={value} value={value}>
              {value === "buy" && !hasProfile ? "What traders sell, price" : label}
            </option>
          ))}
        </select>
      </label>
      {list.length > 0 && (
        <div role="table" aria-labelledby={title} className="text-13">
          <TableHead board={board} />
          <div role="rowgroup">
            {shown.map((row) => {
              const isOpen = row === open;
              return (
                <RoundRow
                  key={row.round.id}
                  row={row}
                  gate={board.gate}
                  condition={board.condition}
                  caliber={isMixed ? caliberName(row.round.caliber) : null}
                  isOpen={isOpen}
                  inline={board.inline}
                  onPress={() => board.toggle(row.round.id)}
                >
                  {isOpen ? details : null}
                </RoundRow>
              );
            })}
          </div>
        </div>
      )}
      <Rest board={board} onShowAll={onShowAll} />
    </Card>
  );
}

/** What the table leaves out, and how to see it. */
function Rest({ board, onShowAll }: { board: AmmoBoardState; onShowAll: () => void }) {
  const { list, hidden, query, isCut, hasProfile } = board;
  const box = "border-t border-[var(--color-border)] px-4";
  if (isCut) {
    return (
      <div className={cn(box, "py-3")}>
        <Button variant="secondary" className="h-11" onClick={onShowAll}>
          Show all {list.length}
        </Button>
      </div>
    );
  }
  if (hidden > 0 && (query !== "" || list.length === 0)) {
    const [are, them] = hidden === 1 ? ["round is", "it"] : ["rounds are", "them"];
    return (
      <p className={cn(box, "py-5 text-sm")}>
        {hidden} {are} hidden because{" "}
        {hasProfile ? `you can’t buy ${them}` : `no trader sells ${them}`}.{" "}
        <button
          type="button"
          onClick={() => board.setOnlyBuyable(false)}
          className={cn(
            "min-h-7 rounded-[var(--radius)] px-1 font-semibold text-[var(--color-primary-text)] hover:underline max-lg:min-h-11",
            focusRing,
          )}
        >
          Show {them}
        </button>
      </p>
    );
  }
  if (list.length > 0) return null;
  return (
    <p className={cn(box, "py-7 text-sm")}>
      No rounds match. Try a round like M855, a caliber like 9x19, or one of your guns.
    </p>
  );
}
