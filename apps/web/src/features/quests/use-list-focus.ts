import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Quest } from "@tarkov/data";

export const questRowId = (quest: Quest): string => `quest-${quest.slug}`;

interface Request {
  readonly id: string;
  /** Where to scroll its row to, or `null` to leave the page where it is. */
  readonly block: ScrollLogicalPosition | null;
}

/** Keeps focus and the page where the player is looking while the list changes around them. */
export function useListFocus() {
  const list = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const done = useRef(request);
  useEffect(() => {
    if (request === null || done.current === request) return;
    done.current = request;
    const button = document.getElementById(request.id);
    (button ?? list.current)?.focus({ preventScroll: true });
    const { block } = request;
    if (block !== null) button?.closest("li")?.scrollIntoView?.({ block });
  }, [request]);

  const pressed = useRef<{ element: Element; top: number } | null>(null);
  useLayoutEffect(() => {
    if (pressed.current === null) return;
    const { element, top } = pressed.current;
    pressed.current = null;
    if (!element.isConnected) return;
    const moved = element.getBoundingClientRect().top - top;
    if (moved !== 0) window.scrollBy(0, moved);
  });

  return {
    /** For what holds the list, which takes focus when the row asked for isn't in it. */
    list,
    /** Moves focus to a quest's row once it is drawn. */
    goTo: (quest: Quest, block: ScrollLogicalPosition | null) =>
      setRequest({ id: questRowId(quest), block }),
    /** Keeps what was pressed under the finger when something above it opens, closes or goes. */
    stay: (element: Element) => {
      pressed.current = { element, top: element.getBoundingClientRect().top };
    },
  };
}
