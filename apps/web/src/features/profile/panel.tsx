import { useId, type ReactNode } from "react";

/** One titled group of settings on the profile page. */
export function Panel({
  id,
  title,
  children,
}: {
  /** For a link to this group. */
  id?: string;
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className="flex scroll-mt-4 flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] px-4 pb-4 pt-4 sm:px-5"
    >
      <h2 id={titleId} className="text-lg font-semibold leading-snug">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A setting: what it is on the left, its control on the right. */
export function Setting({
  label,
  note,
  children,
}: {
  label: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:gap-x-4 border-t border-[var(--color-border)] pt-3">
      <div className="min-w-0 flex-[1_1_7.5rem] text-sm">
        {label}
        {note !== undefined && (
          <p className="mt-0.5 text-13 text-[var(--color-muted-foreground)]">{note}</p>
        )}
      </div>
      {children}
    </div>
  );
}
