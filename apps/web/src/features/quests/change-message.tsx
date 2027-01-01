import { useEffect, useRef } from "react";
import { Card, cn, focusRing } from "@tarkov/ui";
import type { QuestChange } from "./changes.js";
import { onSinglePress } from "./single-press.js";

/**
 * What a change to the player's quests did, and the way back. It stays at the bottom of the
 * screen, and takes focus from the button that made the change, which may be gone.
 */
export function ChangeMessage({
  change,
  isStored,
  onAddOpened,
  onUndo,
  onClose,
}: {
  change: QuestChange;
  isStored: boolean;
  onAddOpened: () => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), [change]);
  const press = cn(
    "min-h-11 min-w-11 rounded-[var(--radius)] text-left font-semibold text-[var(--color-primary-text)]",
    focusRing,
  );
  return (
    <Card
      ref={box}
      role="status"
      aria-label="What changed"
      tabIndex={-1}
      className="sticky bottom-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-[var(--color-primary)] bg-[var(--color-divider)] px-4 py-2 shadow-[0_6px_24px_rgb(0_0_0/0.5)] outline-none"
    >
      <p className="min-w-0 flex-[1_1_260px] max-[43.8125rem]:basis-full">
        {change.text}
        {!isStored && " This isn’t saved, so it’s gone when you close the page."}
      </p>
      {change.opened.length > 0 && (
        <button type="button" className={press} onClick={onSinglePress(onAddOpened)}>
          {change.opened.length === 1 ? "Add it" : "Add them"}
        </button>
      )}
      <button type="button" className={press} onClick={onSinglePress(onUndo)}>
        Undo
      </button>
      <button
        type="button"
        className={cn(press, "text-[var(--color-foreground-2)]")}
        onClick={onClose}
      >
        Close
      </button>
    </Card>
  );
}
