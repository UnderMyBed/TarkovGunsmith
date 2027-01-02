import type { HideoutData, HideoutLog, PriceGate, QuestData, QuestProgress } from "@tarkov/data";
import { hideoutBook } from "../hideout/book.js";
import { hideoutView, type HideoutView } from "../hideout/needs.js";
import { questNeeds } from "../hideout/quest-needs.js";

/** The player's hideout without prices: Home shows none of them, so it never asks for them. */
export const homeHideout = (
  data: HideoutData,
  log: HideoutLog,
  gate: PriceGate,
  quests: QuestData | undefined,
  progress: QuestProgress,
): HideoutView =>
  hideoutView({
    book: hideoutBook(data),
    log,
    gate,
    prices: null,
    questNeeds: questNeeds(quests, progress),
  });
