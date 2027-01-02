export const quoted = (name: string): string => `“${name}”`;

/** "1 quest", "1,200 quests". */
export const plural = (count: number, word: string): string =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

export const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "A, B and C". Past `max`, the last ones are counted: "A, B and 4 more". */
export function listed(words: readonly string[], max = Infinity, joint = "and"): string {
  const shown =
    words.length <= max ? words : [...words.slice(0, max - 1), `${words.length - max + 1} more`];
  if (shown.length < 2) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} ${joint} ${shown.at(-1)}`;
}
