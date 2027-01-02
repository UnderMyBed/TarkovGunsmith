import { useEffect, useRef } from "react";

/** Goes to the row a link opened, once: as soon as it is drawn, which `ids` is `null` until. */
export function useLinkedRow(
  ids: readonly string[] | null,
  goTo: (ids: readonly string[], block: ScrollLogicalPosition) => void,
  block: ScrollLogicalPosition,
): void {
  const hasGone = useRef(false);
  useEffect(() => {
    if (ids === null || hasGone.current) return;
    hasGone.current = true;
    goTo(ids, block);
  });
}
