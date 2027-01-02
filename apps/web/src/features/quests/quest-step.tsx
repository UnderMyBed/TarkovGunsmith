import { useId, type ReactNode } from "react";
import type { QuestStep } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { Counter, CounterButton, TickBox } from "../lists/count.js";
import { ItemPicture } from "../lists/item-picture.js";
import type { DetailStep } from "./details.js";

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
          // A counter there is no room for beside it goes under it.
          isCounter ? "min-w-0 flex-[1_1_6.5rem]" : "min-w-0 flex-1",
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
  const line = "flex items-center gap-x-2.5";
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
        <div role="group" {...about} className={cn(line, "min-w-0 flex-1 flex-wrap gap-y-1.5")}>
          {content}
          <Counter>
            <CounterButton
              label="One less"
              isOff={details.count <= 0}
              onPress={(el) => onCount(step, (count) => count - 1, el)}
            >
              −
            </CounterButton>
            <span aria-live="polite" className="min-w-11 text-center font-mono text-13">
              {countText}
            </span>
            <CounterButton
              label="One more"
              isOff={isDone}
              onPress={(el) => onCount(step, (count) => count + 1, el)}
            >
              +
            </CounterButton>
          </Counter>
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
          <TickBox />
          {content}
          {sum !== "" && <span className="font-mono text-13">×{sum}</span>}
        </label>
      )}
      {children}
    </li>
  );
}
