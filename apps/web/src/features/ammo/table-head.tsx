import type { ReactNode } from "react";
import { cn, focusRing } from "@tarkov/ui";
import { PLATED_CLASSES, ROW_GRID } from "./round-row.js";
import type { RoundSort } from "./sort.js";
import type { AmmoBoardState } from "./use-ammo-board.js";

/** The column names. Most of them sort, and a class's shoots at that class. */
export function TableHead({ board }: { board: AmmoBoardState }) {
  return (
    <div role="rowgroup">
      <div
        role="row"
        className={cn(
          ROW_GRID,
          "min-h-10 border-t border-t-[var(--color-border)] py-[5px] text-12 text-[var(--color-muted-foreground)] max-lg:py-0.5 max-lg:[grid-template-areas:'n_a_b_c_d_e_k']",
        )}
      >
        <div role="columnheader" className="text-left font-normal max-lg:[grid-area:n]">
          <span className="sr-only">Round</span>
          <span aria-hidden className="lg:hidden">
            Class
          </span>
        </div>
        <SortHead board={board} by="kill" className="max-lg:[grid-area:k] max-lg:text-right">
          To kill
        </SortHead>
        {PLATED_CLASSES.map(({ cls, area }) => (
          <ClassHead key={cls} board={board} cls={cls} className={area} />
        ))}
        <SortHead board={board} by="damage" className="text-right max-lg:hidden">
          Damage
        </SortHead>
        <SortHead board={board} by="penetration" className="text-right max-lg:hidden">
          Pen
        </SortHead>
        <SortHead board={board} by="buy" className="pl-3.5 text-left max-lg:hidden">
          Where to get it, price
        </SortHead>
      </div>
    </div>
  );
}

const BUTTON = cn(
  "min-h-[30px] w-full whitespace-nowrap rounded-[var(--radius)] text-inherit hover:text-[var(--color-foreground)] max-lg:min-h-11",
  focusRing,
);

function SortHead({
  board,
  by,
  className,
  children,
}: {
  board: AmmoBoardState;
  by: RoundSort;
  className?: string;
  children: ReactNode;
}) {
  const on = board.sort === by;
  const direction = by === "kill" || by === "buy" ? "ascending" : "descending";
  return (
    <div
      role="columnheader"

      aria-sort={on ? direction : undefined}
      className={cn("text-center font-normal", className)}
    >
      <button
        type="button"
        onClick={() => board.setSort(by)}
        style={{ textAlign: "inherit" }}
        className={cn(BUTTON, on && "font-semibold text-[var(--color-foreground)]")}
      >
        {children}
        {on && <span aria-hidden> ↓</span>}
      </button>
    </div>
  );
}

function ClassHead({
  board,
  cls,
  className,
}: {
  board: AmmoBoardState;
  cls: (typeof PLATED_CLASSES)[number]["cls"];
  className: string;
}) {
  const on = board.armorClass === cls;
  return (
    <div role="columnheader" className={cn("font-normal", className)}>
      <button
        type="button"
        aria-pressed={on}
        aria-label={`Class ${cls}`}
        onClick={() => board.setArmorClass(cls)}
        className={cn(
          BUTTON,
          on && "bg-[var(--color-selected)] font-semibold text-[var(--color-primary-text)]",
        )}
      >
        <span className="max-lg:hidden">Class </span>
        {cls}
      </button>
    </div>
  );
}
