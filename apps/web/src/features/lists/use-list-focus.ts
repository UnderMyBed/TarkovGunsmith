import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Marks the element that holds a row and the details under it. */
const ROW = "data-list-row";
export const LIST_ROW = { [ROW]: "" };

const topOf = (element: Element): number => element.getBoundingClientRect().top;

/** An element, and how far down the screen it was. */
interface Place {
  readonly element: Element;
  readonly top: number;
}

interface Request {
  /** Ids of elements, the first there is being the one that is meant. */
  readonly ids: readonly string[];
  /** Where to scroll it to, or `null` to leave the page where it is. */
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
    const { ids, block } = request;
    const [target] = ids.flatMap((id) => document.getElementById(id) ?? []);
    (target ?? list.current)?.focus({ preventScroll: true });
    if (block === null || target === undefined) return;
    // A row without the details under it, which can be taller than the screen.
    (target.closest(`[${ROW}]`)?.firstElementChild ?? target).scrollIntoView?.({ block });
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
    /** For what holds the list, which takes focus when what is asked for isn't there. */
    list,
    /** Moves focus to the first of these there is, once it is drawn. */
    goTo: (ids: string | readonly string[], block: ScrollLogicalPosition | null) =>
      setRequest({ ids: typeof ids === "string" ? [ids] : ids, block }),
    /**
     * Keeps what was pressed under the finger when something above it opens, closes or goes. When
     * its own row goes, the next one of its group takes that place, or else the list stays.
     */
    stay: (element: Element) => {
      const row = element.closest(`[${ROW}]`);
      const next = row?.nextElementSibling;
      pressed.current = [
        { element, top: topOf(element) },
        ...(row && next ? [{ element: next, top: topOf(row) }] : []),
        ...(list.current ? [{ element: list.current, top: topOf(list.current) }] : []),
      ];
    },
  };
}
