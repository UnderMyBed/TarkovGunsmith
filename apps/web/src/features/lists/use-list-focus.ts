import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Marks the element that holds a row and the details under it. */
const ROW = "data-list-row";
export const LIST_ROW = { [ROW]: "" };

const topOf = (element: Element): number => element.getBoundingClientRect().top;

/** What was pressed, where it and the list were on the screen, and the row it was in. */
interface Pressed {
  readonly element: Element;
  readonly top: number;
  readonly listTop: number;
  /** The row's place in the list, or `null`. */
  readonly row: number | null;
  /** The id of what to keep in its place, if that isn't what was pressed. */
  readonly next: string | null;
  /** Whether it is a row that closes, which can go elsewhere and leave the list as it is. */
  readonly closes: boolean;
}

const rowsIn = (list: Element | null): Element[] => [...(list?.querySelectorAll(`[${ROW}]`) ?? [])];

/** The row at a place now, or the last one before it. */
function rowAt(at: number, list: Element | null): Element | undefined {
  const rows = rowsIn(list);
  return rows[Math.min(at, rows.length - 1)];
}

/** Whether all of it is on the screen, and not under a message at the bottom. */
export function isInSight(element: Element): boolean {
  const { top, bottom } = element.getBoundingClientRect();
  const room = parseFloat(getComputedStyle(element).scrollMarginBottom) || 0;
  return top >= 0 && bottom <= window.innerHeight - room;
}

/** A row can start above the screen when its details are long. The one after it must not. */
const SCREEN_TOP = 12;

interface Request {
  /** Ids of elements, the first there is being the one that is meant. */
  readonly ids: readonly string[];
  /** Whether the row that took the place of the one last pressed comes after those. */
  readonly orNext: boolean;
  /** Whether those only count where they can be seen. */
  readonly inSight: boolean;
  /** Where to scroll it to, or `null` to leave the page where it is. */
  readonly block: ScrollLogicalPosition | null;
}

/** Keeps focus and the page where the player is looking while the list changes around them. */
export function useListFocus() {
  const list = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const done = useRef(request);
  const pressed = useRef<Pressed | null>(null);
  const left = useRef<number | null>(null);
  useEffect(() => {
    if (request === null || done.current === request) return;
    done.current = request;
    const { ids, orNext, inSight, block } = request;
    const next = orNext && left.current !== null ? rowAt(left.current, list.current) : undefined;
    const target =
      ids
        .flatMap((id) => document.getElementById(id) ?? [])
        .find((element) => !inSight || isInSight(element)) ??
      next?.querySelector<HTMLElement>("button") ??
      undefined;
    (target ?? list.current)?.focus({ preventScroll: true });
    if (block === null || target === undefined) return;
    // A row without the details under it, which can be taller than the screen.
    (target.closest(`[${ROW}]`)?.firstElementChild ?? target).scrollIntoView?.({ block });
  }, [request]);

  useLayoutEffect(() => {
    const was = pressed.current;
    pressed.current = null;
    if (was === null) return;
    const moved = () => {
      const next = was.row === null ? undefined : rowAt(was.row, list.current);
      const kept = was.next === null ? was.element : document.getElementById(was.next);
      const hasMoved = was.closes && next !== undefined && !next.contains(was.element);
      if (kept?.isConnected && !hasMoved) return topOf(kept) - was.top;
      const byList = list.current ? topOf(list.current) - was.listTop : 0;
      return next ? Math.min(byList, topOf(next) - SCREEN_TOP) : byList;
    };
    const by = moved();
    if (by !== 0) window.scrollBy(0, by);
  });

  const ask = (
    ids: string | readonly string[],
    block: ScrollLogicalPosition | null,
    { orNext = false, inSight = false } = {},
  ) => setRequest({ ids: typeof ids === "string" ? [ids] : ids, orNext, inSight, block });
  const press = (
    element: Element,
    of: Element | null,
    { next = null, closes = false }: { next?: string | null; closes?: boolean } = {},
  ) => {
    const row = of?.closest(`[${ROW}]`);
    const at = row ? rowsIn(list.current).indexOf(row) : -1;
    left.current = at < 0 ? null : at;
    pressed.current = {
      element,
      top: topOf(element),
      listTop: list.current ? topOf(list.current) : 0,
      row: row?.contains(element) ? left.current : null,
      next,
      closes,
    };
  };

  return {
    /** For what holds the list, which takes focus when what is asked for isn't there. */
    list,
    /** Moves focus to the first of these there is, once it is drawn. */
    goTo: (ids: string | readonly string[], block: ScrollLogicalPosition | null) => ask(ids, block),
    /** The same, and to the row that took the place of the one last pressed if there is none. */
    goToNext: (ids: readonly string[], block: ScrollLogicalPosition | null) =>
      ask(ids, block, { orNext: true }),
    /**
     * Keeps what was pressed under the finger when something above it opens, closes or goes. When
     * it goes itself the list stays, and the row that took its place is in sight.
     * `of` is the row it is about, for a press beside the list.
     */
    stay: (element: Element, of: Element | null = element) => press(element, of),
    /** Puts what has the id `next` where the element is now. */
    replace: (element: Element, next: string) => press(element, element, { next }),
    /**
     * For a button that closes what is under it, and may then go elsewhere. It keeps focus if it
     * can be seen there. If not, what took its place gets it.
     */
    leave: (button: HTMLElement) => {
      press(button, button, { closes: true });
      const item = button.closest("li");
      // Beside the list there are no rows to count, only what was next to it.
      const beside =
        left.current === null ? [item?.nextElementSibling, item?.previousElementSibling] : [];
      const others = beside.flatMap((one) => one?.querySelector("button")?.id ?? []);
      ask([button.id, ...others], "nearest", { orNext: true, inSight: true });
    },
  };
}
