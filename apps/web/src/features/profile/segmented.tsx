import { useId } from "react";
import { cn } from "@tarkov/ui";

const TONES = {
  /** Solid, on a page of settings. */
  solid:
    "px-2 text-sm text-[var(--color-muted-foreground)] sm:px-3 has-[:checked]:bg-[var(--color-foreground)] has-[:checked]:text-[var(--color-background)]",
  /** Quieter, above figures: equal widths with lines between. */
  tint: "border-l border-[var(--color-border-strong)] px-1 text-13 first:border-l-0 has-[:checked]:bg-[var(--color-selected)] has-[:checked]:text-[var(--color-primary-text)] sm:px-3",
} as const;

/** A few choices side by side, one at a time: radio buttons drawn as one control. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  tone = "solid",
  className,
}: {
  /** Names the group to a screen reader. */
  label: string;
  options: readonly {
    readonly value: T;
    readonly label: string;
    /** What a phone shows in place of `label`. */
    readonly short?: string;
  }[];
  /** `null` when nothing is chosen yet. */
  value: T | null;
  onChange: (value: T) => void;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "shrink-0 overflow-clip rounded-[var(--radius)] border border-[var(--color-border-strong)]",
        tone === "tint" ? "grid auto-cols-fr grid-flow-col" : "flex",
        className,
      )}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            "relative grid h-11 min-w-11 cursor-pointer place-items-center whitespace-nowrap hover:text-[var(--color-foreground)] has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-4 has-[:focus-visible]:outline-[var(--color-ring)]",
            TONES[tone],
          )}
        >
          <input
            type="radio"
            name={name}
            aria-label={option.short === undefined ? undefined : option.label}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
          {option.short === undefined ? (
            option.label
          ) : (
            <span aria-hidden>
              <span className="sm:hidden">{option.short}</span>
              <span className="max-sm:hidden">{option.label}</span>
            </span>
          )}
        </label>
      ))}
    </div>
  );
}
