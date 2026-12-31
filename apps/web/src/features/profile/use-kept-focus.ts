import { useEffect, useRef, type RefObject } from "react";

/**
 * Keeps keyboard focus near where it was when the focused control goes away. Put the ref on an
 * element with `tabIndex={-1}` that stays: once `shown` changes and focus has been lost to the
 * page, it takes focus, so its text is read out and Tab goes on from there.
 */
export function useKeptFocus<T extends HTMLElement>(shown: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  const last = useRef(shown);
  useEffect(() => {
    if (last.current === shown) return;
    last.current = shown;
    const { activeElement, body } = document;
    if (activeElement === null || activeElement === body) {
      ref.current?.focus({ preventScroll: true });
    }
  }, [shown]);
  return ref;
}
