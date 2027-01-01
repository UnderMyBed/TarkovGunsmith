import { cn, focusRing } from "@tarkov/ui";
import type { BenchWarning } from "./warnings.js";

/** What is wrong with the build, one line each, with a way to the fix. */
export function WarningBar({
  warnings,
  onAct,
}: {
  warnings: readonly BenchWarning[];
  onAct: (action: NonNullable<BenchWarning["action"]>) => void;
}) {
  if (warnings.length === 0) return null;
  return (
    <ul
      aria-label="Problems with this build"
      className="rounded-[var(--radius-panel)] bg-[var(--color-warning)] px-4 py-1 text-sm text-[var(--color-warning-foreground)]"
    >
      {warnings.map(({ text, action }) => (
        <li key={text} className="flex flex-wrap items-center gap-x-3.5 py-1">
          <span className="flex-[1_1_260px] py-1.5">{text}</span>
          {action !== null && (
            <button
              type="button"
              onClick={() => onAct(action)}
              className={cn(
                "rounded-[var(--radius)] py-2 max-lg:min-h-11 text-[var(--color-warning-link)] underline underline-offset-2",
                focusRing,
              )}
            >
              {action.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
