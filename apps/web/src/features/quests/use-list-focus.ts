import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Quest } from "@tarkov/data";

export const questRowId = (quest: Quest): string => `quest-${quest.slug}`;

/** Marks the element that holds a quest's row and the details under it. */
const ROW = "data-quest-row";
export const QUEST_ROW = { [ROW]: "" };

const topOf = (element: Element): number => element.getBoundingClientRect().top;

/** An element, and how far down the screen it was. */
interface Place {
  readonly element: Element;
  readonly top: number;
}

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

  const pressed = useRef<readonly Place[]>([]);
  useLayoutEffect(() => {
    const place = pressed.current.find(({ element }) => element.isConnected);
    pressed.current = [];
    if (place === undefined) return;
    const moved = topOf(place.element) - place.top;
    if (moved !== 0) window.scrollBy(0, moved);
  });

  return {
    /** For what holds the list, which takes focus when the row asked for isn't in it. */
    list,
    /** Moves focus to a quest's row once it is drawn. */
    goTo: (quest: Quest, block: ScrollLogicalPosition | null) =>
      setRequest({ id: questRowId(quest), block }),
    /**
     * Keeps what was pressed under the finger when something above it opens, closes or goes. When
     * its own row goes, the next one takes that place.
     */
    stay: (element: Element) => {
      const row = element.closest(`[${ROW}]`);
      const rows = [...(list.current?.querySelectorAll(`[${ROW}]`) ?? [])];
      const next = row === null ? undefined : rows[rows.indexOf(row) + 1];
      pressed.current = [
        { element, top: topOf(element) },
        ...(row !== null && next ? [{ element: next, top: topOf(row) }] : []),
        ...(list.current ? [{ element: list.current, top: topOf(list.current) }] : []),
      ];
    },
  };
}
