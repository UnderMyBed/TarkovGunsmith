import { useId, type ReactNode } from "react";
import { cn } from "@tarkov/ui";

/** Some rows of a list beside the map, under a small heading. */
export function ListPart({
  title,
  isFirst = false,
  children,
}: {
  title: string;
  isFirst?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(!isFirst && "border-t border-[var(--color-border)]")}
    >
      <h3 id={id} className="px-4 pb-1 pt-3 text-13 text-[var(--color-muted-foreground)]">
        {title}
      </h3>
      {children}
    </section>
  );
}

export const ListNote = ({
  isWarning = false,
  children,
}: {
  isWarning?: boolean;
  children: string;
}) => (
  <p
    className={cn(
      "px-4 py-3 text-13",
      isWarning ? "text-[var(--color-worse)]" : "text-[var(--color-foreground-2)]",
    )}
  >
    {children}
  </p>
);

/** A row that shows something on the map when it is pressed, or is only read with no `onPress`. */
export function PlaceRow({
  isOn = false,
  onPress,
  children,
}: {
  isOn?: boolean;
  onPress: (() => void) | null;
  children: ReactNode;
}) {
  const line = "flex min-h-12 w-full items-center gap-3 px-4 py-1.5 text-left leading-[1.35]";
  return (
    <li>
      {onPress === null ? (
        <div className={line}>{children}</div>
      ) : (
        <button
          type="button"
          aria-pressed={isOn}
          onClick={onPress}
          className={cn(
            line,
            isOn ? "bg-[var(--color-selected)]" : "hover:bg-[var(--color-divider)]",
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
          )}
        >
          {children}
        </button>
      )}
    </li>
  );
}

/** The line under a row's name. */
export const RowNote = ({ isNeed = false, children }: { isNeed?: boolean; children: string }) => (
  <small
    className={cn(
      "block text-[12.5px]",
      isNeed ? "text-[var(--color-worse)]" : "text-[var(--color-muted-foreground)]",
    )}
  >
    {children}
  </small>
);
