import type { ReactNode } from "react";
import { Card, cn, focusRing } from "@tarkov/ui";

/** For a link or button in a panel's heading, or under its list. */
export const PANEL_LINK = cn(
  "inline-flex min-h-11 items-center whitespace-nowrap rounded-[var(--radius)] text-sm font-semibold text-[var(--color-primary-text)] hover:underline",
  focusRing,
);

/** A row that is one link, as wide as its panel's content with its highlight past it. */
export const ROW = cn(
  "-mx-2 flex min-h-[50px] items-center gap-2.5 rounded-[var(--radius)] px-2 py-[5px] hover:bg-[var(--color-divider)]",
  focusRing,
);

/** One block of Home. `aside` is the link at the heading's end. */
export function Panel({
  title,
  aside,
  note,
  className,
  children,
}: {
  title: string;
  aside?: ReactNode;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card role="region" aria-label={title} className={cn("p-4 max-sm:py-3.5", className)}>
      <div className="-mt-2.5 mb-0.5 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 className="text-lg font-semibold leading-tight">{title}</h2>
        {aside}
      </div>
      {note !== undefined && (
        <p className="-mt-1 mb-1.5 text-13 text-[var(--color-muted-foreground)]">{note}</p>
      )}
      {children}
    </Card>
  );
}
