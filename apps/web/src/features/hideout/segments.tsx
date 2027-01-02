import { cn } from "@tarkov/ui";

export interface Segment<T> {
  readonly value: T;
  readonly label: string;
  /** What a screen reader says, where the label is too short for it. */
  readonly name?: string;
}

/** Buttons in one frame, the one that is on marked. Arrow keys don't press them, as they would radios. */
export function Segments<T extends string | number>({
  label,
  segments,
  value,
  onId,
  isEven = false,
  className,
  onPick,
}: {
  label: string;
  segments: readonly Segment<T>[];
  value: T;
  /** The id of the one that is on. */
  onId?: string;
  /** Whether all are as wide as each other, and fill the frame. */
  isEven?: boolean;
  className?: string;
  onPick: (value: T, button: HTMLElement) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex overflow-hidden rounded-[var(--radius)] border border-[var(--color-border-strong)]",
        className,
      )}
    >
      {segments.map((segment) => {
        const isOn = segment.value === value;
        return (
          <button
            key={segment.value}
            id={isOn ? onId : undefined}
            type="button"
            aria-label={segment.name}
            aria-pressed={isOn}
            onClick={(e) => onPick(segment.value, e.currentTarget)}
            className={cn(
              "h-11 whitespace-nowrap border-l border-[var(--color-border-strong)] text-sm first:border-l-0",
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]",
              isEven ? "min-w-0 flex-1" : "px-3.5 max-[43.8125rem]:flex-1 max-[43.8125rem]:px-0",
              isOn
                ? "bg-[var(--color-selected)] font-semibold text-[var(--color-primary-text)]"
                : "text-[var(--color-foreground-2)] hover:text-[var(--color-foreground)]",
            )}
          >
            {segment.label}
          </button>
        );
      })}
    </div>
  );
}
