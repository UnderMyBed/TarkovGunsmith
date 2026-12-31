import { useId } from "react";
import { cn } from "@tarkov/ui";

/** A few choices side by side, one at a time: radio buttons drawn as one control. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** Names the group to a screen reader. */
  label: string;
  options: readonly { readonly value: T; readonly label: string }[];
  /** `null` when nothing is chosen yet. */
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "flex shrink-0 overflow-clip rounded-[var(--radius)] border border-[var(--color-border-strong)]",
        className,
      )}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="relative grid h-11 min-w-11 cursor-pointer place-items-center px-2 sm:px-3 text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] has-[:checked]:bg-[var(--color-foreground)] has-[:checked]:font-semibold has-[:checked]:text-[var(--color-background)] has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-4 has-[:focus-visible]:outline-[var(--color-ring)]"
        >
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
