import type { ReactNode } from "react";
import { Button, cn } from "@tarkov/ui";
import { onSinglePress } from "./single-press.js";
import { LIST_ROW } from "./use-list-focus.js";

/** One row of a list, as a button. What it opens goes under it, or beside the list. */
export function ListRow({
  id,
  isOpen,
  inline,
  columns,
  onPress,
  onDetails,
  after,
  details,
  children,
}: {
  id: string;
  isOpen: boolean;
  /** Whether details open under the row, which then says if they are. */
  inline: boolean;
  /** The grid columns of what the button holds. */
  columns: string;
  onPress: (button: HTMLElement) => void;
  /** Moves focus to the details beside the list, which come after all of it. */
  onDetails: () => void;
  /** A button of its own at the end of the row. */
  after?: ReactNode;
  /** What goes under the row, or `null`. */
  details: ReactNode;
  children: ReactNode;
}) {
  return (
    <li {...LIST_ROW}>
      <div
        className={cn(
          "relative flex items-center border-l-[3px] border-t border-t-[var(--color-border)]",
          isOpen
            ? "border-l-[var(--color-primary)] bg-[var(--color-selected)]"
            : "border-l-transparent hover:bg-[var(--color-divider)]",
        )}
      >
        <button
          id={id}
          type="button"
          aria-pressed={inline ? undefined : isOpen}
          aria-expanded={inline ? isOpen : undefined}
          aria-controls={inline && isOpen ? `${id}-details` : undefined}
          onClick={onSinglePress(onPress)}
          className={cn(
            "grid min-h-14 min-w-0 flex-1 items-center gap-x-3 py-2 pl-[13px] pr-4 text-left max-[43.8125rem]:py-2.5 max-[43.8125rem]:pl-[9px] max-[43.8125rem]:pr-3",
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
            columns,
          )}
        >
          {children}
        </button>
        {isOpen && !inline && <ToDetails onPress={onDetails} />}
        {after}
      </div>
      {details !== null && (
        <div
          id={`${id}-details`}
          className="border-t border-[var(--color-border)] bg-[var(--color-muted)] p-4"
        >
          {details}
        </div>
      )}
    </li>
  );
}

/** For the keyboard: seen only while it has focus. */
export const ToDetails = ({ onPress }: { onPress: () => void }) => (
  <Button
    onClick={onPress}
    className="pointer-events-none absolute right-3 h-11 px-3.5 text-13 font-semibold opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100"
  >
    Go to details
  </Button>
);

/** The second line of a row. On a phone it goes on for two lines, or three for a long one. */
export const RowText = ({
  isLocked,
  isLong = false,
  children,
}: {
  isLocked: boolean;
  isLong?: boolean;
  children: string;
}) => (
  <span
    className={cn(
      "block truncate text-13 leading-[1.35] max-[43.8125rem]:whitespace-normal",
      isLong ? "max-[43.8125rem]:line-clamp-3" : "max-[43.8125rem]:line-clamp-2",
      isLocked ? "text-[var(--color-worse)]" : "text-[var(--color-muted-foreground)]",
    )}
  >
    {children}
  </span>
);
