import type { MouseEvent } from "react";

/**
 * For a button that makes way for another when pressed: a double click's second press would land on
 * that one.
 */
export const onSinglePress =
  (act: (button: HTMLElement) => void) =>
  (event: MouseEvent<HTMLElement>): void => {
    if (event.detail < 2) act(event.currentTarget);
  };
