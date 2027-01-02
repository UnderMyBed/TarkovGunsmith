import { useEffect, useRef, type ReactNode } from "react";
import { Card, cn, focusRing } from "@tarkov/ui";
import { onSinglePress } from "./single-press.js";

/** A button in the message, by its label. */
export function MessageButton({
  className,
  onPress,
  children,
}: {
  className?: string;
  onPress: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      className={cn(
        "min-h-11 min-w-11 rounded-[var(--radius)] text-left font-semibold text-[var(--color-primary-text)]",
        focusRing,
        className,
      )}
      onClick={onSinglePress(onPress)}
    >
      {children}
    </button>
  );
}

/**
 * What a change did, and the way back. It stays at the bottom of the screen, and takes focus from
 * the button that made the change, which may be gone.
 */
export function ChangeMessage({
  change,
  isStored,
  keepsFocus = false,
  onUndo,
  onClose,
  children,
}: {
  change: { readonly text: string };
  isStored: boolean;
  /**
   * For a change whose button stays: focus is only taken when that is gone after all. The page
   * then has the text in a status region of its own.
   */
  keepsFocus?: boolean;
  onUndo: () => void;
  onClose: () => void;
  /** More to do about it, before Undo. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { activeElement, body } = document;
    if (!keepsFocus || activeElement === null || activeElement === body) {
      box.current?.focus({ preventScroll: true });
    }
  }, [change, keepsFocus]);
  return (
    <Card
      ref={box}
      role={keepsFocus ? "group" : "status"}
      aria-label="What changed"
      tabIndex={-1}
      className="sticky bottom-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-[var(--color-primary)] bg-[var(--color-divider)] px-4 py-2 shadow-[0_6px_24px_rgb(0_0_0/0.5)] outline-none"
    >
      <p className="min-w-0 flex-[1_1_260px] max-[43.8125rem]:basis-full">
        {change.text}
        {!isStored && " This isn’t saved, so it’s gone when you close the page."}
      </p>
      {children}
      <MessageButton onPress={onUndo}>Undo</MessageButton>
      <MessageButton className="text-[var(--color-foreground-2)]" onPress={onClose}>
        Close
      </MessageButton>
    </Card>
  );
}
