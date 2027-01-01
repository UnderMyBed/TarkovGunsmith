import { cn, focusRing } from "@tarkov/ui";

/** How the page's dropdowns look. */
export const SELECT = cn(
  "h-11 min-w-0 max-w-full rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-input)] px-3 text-sm text-[var(--color-foreground)]",
  focusRing,
);
