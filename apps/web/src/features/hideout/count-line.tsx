import { useId, useState } from "react";
import { ITEM_COUNT_CAP } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { Counter, CounterButton, TickBox } from "../lists/count.js";
import { ItemPicture } from "../lists/item-picture.js";
import { typedCount } from "./counts.js";
import type { ItemLine } from "./item-line.js";
import { itemName, type HideoutView } from "./needs.js";

/** What counting an item does. The element pressed is for keeping it in place. */
export interface CountActs {
  readonly onTick: (line: ItemLine, pressed: Element) => void;
  readonly onCount: (line: ItemLine, next: (count: number) => number, pressed: Element) => void;
}

/** One item to tick off, and to count when more than one is asked for. */
export function CountLine({
  view,
  line,
  hasPicture = false,
  onTick,
  onCount,
}: CountActs & { view: HideoutView; line: ItemLine; hasPicture?: boolean }) {
  const note = useId();
  const name = itemName(view, line.item);
  const needed = line.count.toLocaleString("en-US");
  return (
    <li
      className={cn(
        "flex min-h-12 flex-wrap items-center gap-x-2.5 gap-y-1.5 max-[43.8125rem]:gap-x-1.5 border-t border-[var(--color-border)] py-1.5 leading-[1.35]",
        !hasPicture && "first:border-t-0",
      )}
    >
      {/* The counter goes under a name there is no room for beside it. */}
      <label className="flex min-h-11 min-w-0 flex-[1_1_9.5rem] cursor-pointer items-center gap-2.5 max-[43.8125rem]:gap-2">
        <input
          type="checkbox"
          aria-label={`I have ${needed} ${name}${line.foundInRaid ? ", found in raid" : ""}`}
          aria-describedby={note}
          checked={line.isDone}
          onChange={(e) => onTick(line, e.target)}
          className="peer sr-only"
        />
        <TickBox />
        {hasPicture && <ItemPicture item={line.item} className="size-9" />}
        <span
          className={cn("min-w-0 flex-1", line.isDone && "text-[var(--color-muted-foreground)]")}
        >
          <span className={cn(line.isDone && "line-through decoration-[var(--color-tile-2)]")}>
            {line.name}
          </span>
          <small id={note} className="block text-[12.5px] text-[var(--color-muted-foreground)]">
            {line.note}
          </small>
        </span>
      </label>
      {line.count > 1 && <Count name={name} line={line} onCount={onCount} />}
    </li>
  );
}

const BUTTON = "w-[2.25rem] max-[43.8125rem]:w-11";

function Count({
  name,
  line,
  onCount,
}: { name: string; line: ItemLine } & Pick<CountActs, "onCount">) {
  /** What is in the field while it is typed in, which can be nothing. */
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Counter>
      <CounterButton
        label={`One less ${name}`}
        isOff={line.held <= 0}
        className={BUTTON}
        onPress={(el) => onCount(line, (count) => count - 1, el)}
      >
        −
      </CounterButton>
      <input
        inputMode="numeric"
        autoComplete="off"
        aria-label={`${name}, how many you have`}
        value={typed ?? String(line.held)}
        onFocus={(e) => e.target.select()}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          const text = e.target.value.replace(/\D/g, "").slice(0, String(ITEM_COUNT_CAP).length);
          setTyped(text);
          onCount(line, () => typedCount(text), e.target);
        }}
        className="h-11 w-[2.125rem] rounded-[4px] bg-transparent text-right font-mono text-13 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)] max-[43.8125rem]:text-base"
      />
      <span className="min-w-[1.875rem] font-mono text-13">
        /{line.count.toLocaleString("en-US")}
      </span>
      <CounterButton
        label={`One more ${name}`}
        isOff={line.held >= ITEM_COUNT_CAP}
        className={BUTTON}
        onPress={(el) => onCount(line, (count) => count + 1, el)}
      >
        +
      </CounterButton>
    </Counter>
  );
}
