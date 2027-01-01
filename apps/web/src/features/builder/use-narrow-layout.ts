import { useCallback, useSyncExternalStore } from "react";

/**
 * Below Tailwind's `lg` breakpoint (64rem), spelled exactly as the built stylesheet spells
 * `max-lg:` — `@media not all and (min-width:64rem)` — so this hook and the CSS agree on every
 * browser, including Safari releases that predate the `(width < 64rem)` range syntax.
 */
export const NARROW_QUERY = "not all and (min-width: 64rem)";

function queryList(query: string): MediaQueryList | null {
  // jsdom has no matchMedia; the desktop layout renders.
  return typeof window === "undefined" || typeof window.matchMedia !== "function"
    ? null
    : window.matchMedia(query);
}

/**
 * Whether a media query matches, following it as the window changes. Read synchronously on the
 * first render, so the desktop layout never flashes on a phone.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = queryList(query);
      if (list === null) return () => {};
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => queryList(query)?.matches ?? false,
    () => false,
  );
}

/**
 * Whether the build page has room for one column only, so the parts and the swap panel take
 * turns. It decides what renders, not how anything looks: styling stays in `max-lg:` / `lg:`
 * classes.
 */
export function useNarrowLayout(): boolean {
  return useMediaQuery(NARROW_QUERY);
}
