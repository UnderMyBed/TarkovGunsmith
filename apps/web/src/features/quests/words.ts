import { listed, quoted } from "../text/words.js";

/** Quest names in quotes, in a sentence. */
export const questNames = (
  quests: readonly { readonly name: string }[],
  max?: number,
  joint?: string,
): string =>
  listed(
    quests.map((quest) => quoted(quest.name)),
    max,
    joint,
  );
