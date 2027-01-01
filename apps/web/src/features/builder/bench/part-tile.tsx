import type { ReactNode } from "react";
import { cn } from "@tarkov/ui";
import { PartPicture } from "./part-picture.js";

/** One slot of the gun: what the slot is, a picture of its part, and the part's short name. */
export function PartTile({
  slot,
  itemId,
  name,
  selected = false,
  locked = false,
  bad = false,
  children,
}: {
  /** What the slot is called. */
  slot: string;
  /** The part in it, or `null` for an open slot. */
  itemId: string | null;
  /** The part's short name. Left out on an open slot. */
  name?: string | undefined;
  selected?: boolean;
  locked?: boolean;
  /** Something is wrong with the part, which `children` says. */
  bad?: boolean;
  /** The last line. */
  children: ReactNode;
}) {
  return (
    <>
      <span className="block truncate text-11 leading-[15px] text-[var(--color-muted-foreground)]">
        {slot}
      </span>
      <span
        className={cn(
          "relative my-0.5 block h-[62px] rounded-[var(--radius)] border",
          itemId === null
            ? "border-dashed border-[var(--color-border-strong)] group-hover:border-[var(--color-primary)]"
            : bad
              ? "border-[var(--color-worse)]"
              : "border-transparent group-hover:border-[var(--color-border-strong)]",
          selected &&
            "border-solid border-[var(--color-primary)] ring-2 ring-[var(--color-primary)]",
        )}
      >
        {itemId === null ? (
          <span
            aria-hidden
            className="grid h-full place-items-center text-22 text-[var(--color-faint)]"
          >
            +
          </span>
        ) : (
          <PartPicture itemId={itemId} className="h-full w-full p-1" />
        )}
        {locked && <LockBadge />}
      </span>
      {name !== undefined && (
        <span className="block truncate text-12 font-semibold leading-4">{name}</span>
      )}
      <span
        className={cn(
          "block text-11 leading-[15px]",
          bad ? "text-[var(--color-worse)]" : "text-[var(--color-muted-foreground)]",
        )}
      >
        {children}
      </span>
    </>
  );
}

/** Marks a locked part, in the corner of its picture. */
export function LockBadge() {
  return (
    <span
      data-testid="locked"
      className="absolute right-1 top-1 grid h-[18px] w-[18px] place-items-center rounded-[var(--radius)] bg-[var(--color-background)] text-[var(--color-primary-text)]"
    >
      <LockIcon />
    </span>
  );
}

function LockIcon() {
  return (
    <svg
      aria-hidden
      width="11"
      height="11"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <rect x="2.5" y="6" width="9" height="6.5" rx="1.2" fill="currentColor" />
      <path d="M4.5 6V4.2a2.5 2.5 0 0 1 5 0V6" />
    </svg>
  );
}
