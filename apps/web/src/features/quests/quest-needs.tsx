import type { Quest } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import type { DetailNeed } from "./details.js";

const PRESS = cn(
  "min-h-8 rounded-[var(--radius)] text-left underline underline-offset-2 max-[62.5rem]:min-h-11",
  focusRing,
);

/** What keeps a quest from the player, or might. */
export function QuestNeeds({
  needs,
  onOpen,
}: {
  needs: readonly DetailNeed[];
  onOpen: (quest: Quest) => void;
}) {
  if (needs.length === 0) return null;
  return (
    <>
      <h3 className="mb-1.5 mt-[18px] text-sm font-semibold leading-[1.45]">What it needs</h3>
      <ul aria-label="What it needs">
        {needs.map(({ text, isMissing, quest, from }, i) => (
          <li
            key={i}
            className={cn(
              "py-1 text-sm",
              isMissing ? "text-[var(--color-worse)]" : "text-[var(--color-muted-foreground)]",
            )}
          >
            {quest === null ? (
              text
            ) : (
              <button type="button" className={PRESS} onClick={() => onOpen(quest)}>
                {text}
              </button>
            )}
            {from.length > 0 && (
              <ul className="flex flex-wrap gap-x-3.5 text-[var(--color-foreground-2)]">
                {from.map(({ quest: one, isDone }) => (
                  <li key={one.slug}>
                    <button
                      type="button"
                      className={cn(PRESS, isDone && "text-[var(--color-muted-foreground)]")}
                      onClick={() => onOpen(one)}
                    >
                      {one.name}
                    </button>
                    {isDone && <span className="text-[var(--color-muted-foreground)]">, done</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
