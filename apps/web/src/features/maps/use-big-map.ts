import { useEffect, useRef, type RefObject } from "react";

/** Everything on the page that is neither around `element` nor in it. */
function besides(element: Element): Element[] {
  const others: Element[] = [];
  for (let at = element; at.parentElement !== null && at !== document.body; at = at.parentElement) {
    others.push(...[...at.parentElement.children].filter((child) => child !== at));
  }
  return others;
}

const stopsIn = (element: Element): HTMLElement[] =>
  [...element.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]), select, a[href]')].filter(
    (stop) => stop.offsetWidth > 0,
  );

/**
 * Makes `section` a dialog over the whole screen while it is big: the page behind can't be
 * reached or scrolled, and Tab goes round inside it. `toggle` has focus when it opens and after.
 */
export function useBigMap(
  isBig: boolean,
  section: RefObject<HTMLElement | null>,
  toggle: RefObject<HTMLButtonElement | null>,
): void {
  const wasBig = useRef(isBig);
  useEffect(() => {
    if (wasBig.current === isBig) return;
    wasBig.current = isBig;
    toggle.current?.focus({ preventScroll: true });
  }, [isBig, toggle]);

  useEffect(() => {
    const element = section.current;
    if (!isBig || element === null) return;
    const hidden = besides(element).filter((other) => !other.hasAttribute("inert"));
    for (const other of hidden) other.setAttribute("inert", "");
    const { scrollX, scrollY } = window;
    const { style } = document.documentElement;
    const { overflow } = style;
    style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const stops = stopsIn(element);
      const { activeElement } = document;
      const last = event.shiftKey ? stops[0] : stops.at(-1);
      const isLeaving = activeElement === last || !element.contains(activeElement);
      if (!isLeaving) return;
      event.preventDefault();
      stops.at(event.shiftKey ? -1 : 0)?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      for (const other of hidden) other.removeAttribute("inert");
      style.overflow = overflow;
      // Without the map in it the page was shorter.
      window.scrollTo(scrollX, scrollY);
    };
  }, [isBig, section]);
}
