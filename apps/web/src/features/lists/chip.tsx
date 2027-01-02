import { cn, focusRing } from "@tarkov/ui";

/** One of a few choices, with how many it holds. */
export function Chip({
  id,
  name,
  count,
  unit,
  isOn,
  className,
  onPress,
}: {
  id?: string;
  name: string;
  count?: number;
  /** What it counts, for where there is room to say so. */
  unit?: string;
  isOn: boolean;
  className?: string;
  onPress: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      aria-pressed={isOn}
      onClick={onPress}
      className={cn(
        "inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border px-3 font-semibold",
        isOn
          ? "border-[var(--color-primary)] bg-[var(--color-selected)] text-[var(--color-primary-text)]"
          : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
        focusRing,
        className,
      )}
    >
      {name}
      {count !== undefined && (
        <>
          {" "}
          <span
            className={cn(
              "font-mono text-12 font-medium",
              !isOn && "text-[var(--color-muted-foreground)]",
            )}
          >
            {count}
            {unit !== undefined && (
              <>
                {" "}
                <span className="max-[43.8125rem]:sr-only">{unit}</span>
              </>
            )}
          </span>
        </>
      )}
    </button>
  );
}
