import { useId, type ReactNode } from "react";
import type { QuestStep } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import type { DetailStep } from "./details.js";
import { ItemPicture } from "./item-picture.js";

/** More than this is a sum to pay in one go, which nobody counts up to. */
const MOST_COUNTED = 250;

/** One step: to tick, to count, or only to read. */
export function QuestStepItem({
  onCount,
  children,
  ...details
}: DetailStep & {
  onCount: (step: QuestStep, next: (count: number) => number, pressed: Element) => void;
  children: ReactNode;
}) {
  const { step, control, countText, isDone } = details;
  const id = useId();
  const isCounter = control === "counter" && step.count <= MOST_COUNTED;
  /** What a sum's tick is worth, which its text leaves out. */
  const sum = control === "counter" && !isCounter ? step.count.toLocaleString("en-US") : "";
  const content = (
    <>
      {details.item !== null && <ItemPicture item={details.item} className="size-9" />}
      <span
        className={cn(
          "min-w-0 flex-1",
          (isDone || details.isElsewhere) && "text-[var(--color-muted-foreground)]",
          isDone && "line-through decoration-[var(--color-tile-2)]",
        )}
      >
        {details.title}
        {details.notes !== "" && (
          <small
            id={`${id}-notes`}
            className="block text-[12.5px] text-[var(--color-muted-foreground)]"
          >
            {details.notes}
          </small>
        )}
      </span>
    </>
  );
  const about = {
    "aria-label": sum === "" ? step.text : `${step.text}: ${sum}`,
    "aria-describedby": details.notes === "" ? undefined : `${id}-notes`,
  };
  const line = "flex items-center gap-2.5";
  return (
    <li
      className={cn(
        line,
        "min-h-12 border-t border-[var(--color-border)] py-1.5 leading-[1.35] first:border-t-0",
      )}
    >
      {control === "none" && (
        <>
          {content}
          {countText !== "" && <span className="font-mono">{countText}</span>}
        </>
      )}
      {isCounter && (
        <div role="group" {...about} className={cn(line, "min-w-0 flex-1")}>
          {content}
          <div className="flex shrink-0 items-center rounded-[var(--radius)] border border-[var(--color-border-strong)]">
            <Press
              label="One less"
              isOff={details.count <= 0}
              onPress={(el) => onCount(step, (count) => count - 1, el)}
            >
              −
            </Press>
            <span aria-live="polite" className="min-w-11 text-center font-mono text-13">
              {countText}
            </span>
            <Press
              label="One more"
              isOff={isDone}
              onPress={(el) => onCount(step, (count) => count + 1, el)}
            >
              +
            </Press>
          </div>
        </div>
      )}
      {control !== "none" && !isCounter && (
        <label className={cn(line, "min-h-11 min-w-0 flex-1 cursor-pointer")}>
          <input
            type="checkbox"
            {...about}
            checked={isDone}
            onChange={(e) => {
              const count = e.target.checked ? step.count : 0;
              onCount(step, () => count, e.target);
            }}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="grid h-5 w-5 shrink-0 place-items-center rounded-[4px] border border-[var(--color-faint)] text-transparent peer-checked:border-[var(--color-primary)] peer-checked:bg-[var(--color-primary)] peer-checked:text-[var(--color-primary-foreground)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-ring)]"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
              <path d="M2 6.5 5 9l5-6" strokeWidth="2" />
            </svg>
          </span>
          {content}
          {sum !== "" && <span className="font-mono text-13">×{sum}</span>}
        </label>
      )}
      {children}
    </li>
  );
}

/** A counter's end keeps its button, which would take the focus with it. */
function Press({
  label,
  isOff,
  onPress,
  children,
}: {
  label: string;
  isOff: boolean;
  onPress: (button: Element) => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isOff || undefined}
      onClick={(e) => !isOff && onPress(e.currentTarget)}
      className="h-11 w-11 text-center text-lg hover:text-[var(--color-primary-text)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)] aria-disabled:cursor-default aria-disabled:text-[var(--color-faint)]"
    >
      {children}
    </button>
  );
}
