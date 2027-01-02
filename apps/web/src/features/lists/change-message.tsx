import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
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

/** Between the message and what is above it, and the edge of the screen. */
const GAP = 12;

/**
 * Keeps what has focus above the message, whatever its height: the page scrolls that much further
 * for it, and for a control that was pressed with the keyboard where the message comes.
 */
function useRoomFor(box: RefObject<HTMLElement | null>, change: unknown) {
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const measure = () => {
      style.setProperty("--message-room", `${(box.current?.offsetHeight ?? 0) + 2 * GAP}px`);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (box.current) observer?.observe(box.current);
    return () => {
      observer?.disconnect();
      style.removeProperty("--message-room");
    };
  }, [box]);
  useEffect(() => {
    const { activeElement } = document;
    if (activeElement === null || !activeElement.matches(":focus-visible")) return;
    if (box.current?.contains(activeElement) !== false) return;
    const { bottom } = activeElement.getBoundingClientRect();
    const over = bottom + GAP - box.current.getBoundingClientRect().top;
    if (over > GAP) window.scrollBy(0, over);
  }, [box, change]);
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
  useRoomFor(box, change);
  return (
    <Card
      ref={box}
      role={keepsFocus ? "group" : "status"}
      aria-label="What changed"
      data-change-message=""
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
