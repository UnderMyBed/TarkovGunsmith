import type { AsidePart, RefitPlan } from "@tarkov/data";
import { Button, cn, focusRing } from "@tarkov/ui";
import { listNames, parentPath } from "./areas.js";
import { PartPicture } from "./part-picture.js";
import { partsOf } from "./swap-options.js";

/** What came off the build and can go back on, each with everything that was on it. */
export function AsideTray({
  aside,
  attachments,
  planOf,
  nameOf,
  onRefit,
  onClear,
}: {
  aside: readonly AsidePart[];
  attachments: Readonly<Record<string, string>>;
  planOf: (part: AsidePart) => RefitPlan;
  nameOf: (itemId: string) => string;
  onRefit: (index: number) => void;
  onClear: () => void;
}) {
  if (aside.length === 0) return null;
  return (
    <section
      aria-label="Set aside"
      className="rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-muted)] px-3.5 py-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">Set aside</h3>
        <button
          type="button"
          onClick={onClear}
          className={cn(
            "rounded-[var(--radius)] py-2 text-sm text-[var(--color-primary-text)]",
            focusRing,
          )}
        >
          Clear
        </button>
      </div>
      <ul className="grid gap-2 @min-[34rem]:grid-cols-2 @min-[54rem]:grid-cols-3">
        {aside.map((part, index) => {
          const plan = planOf(part);
          const on = partsOf(part)
            .slice(1)
            .map((p) => nameOf(p.itemId));
          return (
            // Two entries can be the same part, so the place in the tray is part of the key.
            <li
              key={`${index}:${part.path}:${part.itemId}`}
              className="flex min-w-0 items-center gap-2.5"
            >
              <PartPicture itemId={part.itemId} className="h-10 w-10" />
              <span className="min-w-0 flex-1 text-sm leading-tight">
                {nameOf(part.itemId)}
                {on.length > 0 && (
                  <span
                    className="block truncate text-13 text-[var(--color-foreground-2)]"
                    title={listNames(on)}
                  >
                    With {on.length > 2 ? `${on.length} parts on it` : listNames(on)}
                  </span>
                )}
                <span className="block text-13 text-[var(--color-muted-foreground)]">
                  {placeOf(plan, attachments, nameOf)}
                </span>
              </span>
              {plan.ok && (
                <Button
                  variant="secondary"
                  className="bg-[var(--color-background)] px-3 text-13 max-lg:h-11"
                  aria-label={`Refit ${nameOf(part.itemId)}`}
                  onClick={() => onRefit(index)}
                >
                  Refit
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Where a refit puts the part, or why it cannot go back. */
export function placeOf(
  plan: RefitPlan,
  attachments: Readonly<Record<string, string>>,
  nameOf: (itemId: string) => string,
): string {
  if (!plan.ok) return plan.reason === "no-slot" ? "No slot for it now" : "Clashes with this build";
  const there = attachments[plan.path];
  if (there !== undefined) return `Takes the place of ${nameOf(there)}`;
  const parent = parentPath(plan.path);
  return `Fits ${parent === null ? "the gun" : nameOf(attachments[parent] ?? "")}`;
}
