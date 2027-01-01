import type { Quest, QuestStep } from "@tarkov/data";
import { fold, type QuestBook } from "./book.js";

/** What a search finds of a quest. */
export interface QuestMatch {
  readonly inName: boolean;
  /** The first step that holds the search, when the name doesn't. */
  readonly step: QuestStep | null;
}

export const isSearch = (query: string): boolean => query.trim() !== "";

/**
 * Whether a quest's name, its steps or their items hold `query`, or it is its trader's name.
 * `null` when none do. Case, punctuation and the
 * spaces between words don't count.
 */
export function matchQuest(book: QuestBook, quest: Quest, query: string): QuestMatch | null {
  const part = fold(query);
  const words = book.words.get(quest.slug);
  // One letter left of more that was typed, as in "c++", would find nearly everything.
  const isTooShort = part.length < 2 && part.length < query.trim().length;
  if (part === "" || isTooShort || words === undefined) return null;
  const closed = new RegExp(`(?:^|[ |])${[...part.replaceAll(" ", "")].join(" ?")}`, "u");
  const holds = (text: string) => text.includes(part) || closed.test(text);
  const inName = holds(words.name);
  const at = inName ? -1 : words.steps.findIndex(holds);
  if (!inName && at < 0 && words.trader !== part) return null;
  return { inName, step: quest.steps[at] ?? null };
}
