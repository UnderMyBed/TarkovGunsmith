import type { ReactNode } from "react";

/** The box of a checkbox before it, which has the classes `peer sr-only`. */
export const TickBox = () => (
  <span
    aria-hidden
    className="grid h-5 w-5 shrink-0 place-items-center rounded-[4px] border border-[var(--color-faint)] text-transparent peer-checked:border-[var(--color-primary)] peer-checked:bg-[var(--color-primary)] peer-checked:text-[var(--color-primary-foreground)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-ring)]"
  >
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
      <path d="M2 6.5 5 9l5-6" strokeWidth="2" />
    </svg>
  </span>
);

/** A count between its two buttons. */
export const Counter = ({ children }: { children: ReactNode }) => (
  <div className="ml-auto flex max-w-full shrink-0 items-center rounded-[var(--radius)] border border-[var(--color-border-strong)]">
    {children}
  </div>
);

/** One less or one more. At the end of the count it stays, or the focus would go with it. */
export function CounterButton({
  label,
  isOff,
  className = "w-11",
  onPress,
  children,
}: {
  label: string;
  isOff: boolean;
  className?: string;
  onPress: (button: Element) => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isOff || undefined}
      onClick={(e) => !isOff && onPress(e.currentTarget)}
      className={`${className} h-11 text-center text-lg hover:text-[var(--color-primary-text)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)] aria-disabled:cursor-default aria-disabled:text-[var(--color-faint)]`}
    >
      {children}
    </button>
  );
}
