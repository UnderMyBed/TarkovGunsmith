import { cn, focusRing } from "@tarkov/ui";

/** What is missing without prices, and the way to ask for them again. */
export const NoPrices = ({ onRetry, children }: { onRetry: () => void; children: string }) => (
  <p>
    {children}{" "}
    <button
      type="button"
      onClick={onRetry}
      className={cn(
        "-my-3 min-h-11 rounded-[var(--radius)] font-semibold text-[var(--color-primary-text)]",
        focusRing,
      )}
    >
      Try again
    </button>
  </p>
);
