import { screen, within } from "@testing-library/react";

/** The build page's controls, as the route tests drive them. */

const board = () => within(screen.getByRole("region", { name: "All parts" }));

/** The board's card whose name starts with `name`: "Handguard:" for a fitted part, "Add stock". */
export function cardFor(name: string): HTMLElement {
  return board().getByRole("button", { name: (n) => n.startsWith(name) });
}

/** The board's cards that hold a part. */
export function fittedParts(): HTMLElement[] {
  const shown = screen.queryByRole("region", { name: "All parts" });
  return shown === null ? [] : within(shown).queryAllByRole("button", { name: /^[^,]+: / });
}

/** The board's card that holds the part of that short name. */
export function cardWith(part: string): HTMLElement {
  return board().getByRole("button", { name: (n) => `${n},`.includes(`: ${part},`) });
}

/** Whether the board's card marks its part as locked. */
export function isLocked(card: HTMLElement): boolean {
  return within(card).queryByTestId("locked") !== null;
}

/** The swap list's row for the part whose text matches `name`. */
export function optionFor(name: RegExp): HTMLElement {
  const row = within(screen.getByRole("list", { name: / options$/ }))
    .getAllByRole("listitem")
    .find((li) => name.test(li.textContent ?? ""));
  if (row === undefined) throw new Error(`no ${String(name)} in the swap list`);
  return row;
}

/** A stat's value: the `<dd>` after its `<dt>`. */
export function statOf(label: string): HTMLElement {
  return screen.getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;
}
