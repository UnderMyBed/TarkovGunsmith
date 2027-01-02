/** Lower case, with a space for anything but letters and digits, and apostrophes left out. */
export const fold = (text: string): string =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** What a search looks for, and whether a folded text holds it. */
export interface TextSearch {
  readonly part: string;
  readonly holds: (folded: string) => boolean;
}

/**
 * Looks for `query` in folded texts, wherever the spaces between words are. `null` when there is
 * nothing to look for.
 */
export function textSearch(query: string): TextSearch | null {
  const part = fold(query);
  // One letter left of more that was typed, as in "c++", would find nearly everything.
  if (part === "" || (part.length < 2 && part.length < query.trim().length)) return null;
  const closed = new RegExp(`(?:^|[ |])${[...part.replaceAll(" ", "")].join(" ?")}`, "u");
  return { part, holds: (text) => text.includes(part) || closed.test(text) };
}

/** Whether anything is typed, even something {@link textSearch} finds nothing with. */
export const isSearch = (query: string): boolean => query.trim() !== "";
