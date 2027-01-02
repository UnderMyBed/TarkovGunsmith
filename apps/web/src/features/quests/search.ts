import type { Quest, QuestStep } from "@tarkov/data";
import { textSearch } from "../text/search.js";
import type { QuestBook } from "./book.js";

/** What a search finds of a quest. */
export interface QuestMatch {
  readonly inName: boolean;
  /** The first step that holds the search, when the name doesn't. */
  readonly step: QuestStep | null;
}

/**
 * Whether a quest's name, its steps or their items hold `query`, or it is its trader's name.
 * `null` when none do. Case, punctuation and the spaces between words don't count. A name can also
 * be found by the first letters of some of its words, in any order: "punisher 6".
 */
export function matchQuest(book: QuestBook, quest: Quest, query: string): QuestMatch | null {
  const search = textSearch(query);
  const words = book.words.get(quest.slug);
  if (search === null || words === undefined) return null;
  const { part, holds } = search;
  const starts = ` ${words.name}`;
  const inName = holds(words.name) || part.split(" ").every((word) => starts.includes(` ${word}`));
  const at = inName ? -1 : words.steps.findIndex(holds);
  if (!inName && at < 0 && words.trader !== part) return null;
  return { inName, step: quest.steps[at] ?? null };
}
