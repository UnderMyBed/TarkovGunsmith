import { useMemo } from "react";
import {
  useHideoutLog,
  useHideoutPrices,
  usePlayerProfile,
  useQuestData,
  useQuestProgress,
  type HideoutData,
  type HideoutLog,
} from "@tarkov/data";
import { pricesStatus } from "../builder/build-price.js";
import { hideoutBook } from "./book.js";
import { hideoutView, type HideoutView } from "./needs.js";
import { questNeeds } from "./quest-needs.js";

/** The player's hideout with today's prices, and what is still on its way. */
export function useHideoutView(data: HideoutData) {
  const { gate, hasProfile } = usePlayerProfile();
  const { log, hasLog, isStored } = useHideoutLog();
  const { progress } = useQuestProgress();
  const quests = useQuestData({ enabled: progress.active.length > 0 });
  const query = useHideoutPrices();
  const prices = query.data?.table ?? null;
  const book = useMemo(() => hideoutBook(data), [data]);
  const wanted = useMemo(() => questNeeds(quests.data, progress), [quests.data, progress]);
  const view = useMemo(
    () => hideoutView({ book, log, gate, prices, questNeeds: wanted }),
    [book, log, gate, prices, wanted],
  );
  const status = pricesStatus(query);
  return {
    view,
    gate,
    hasProfile,
    hasLog,
    isStored,
    status,
    retryPrices: () => void query.refetch(),
    /** Whether the order of crafts may still change by itself. */
    isSettling: status.state === "loading" || quests.isLoading,
    /** Whether what the player's quests need had to be left out. */
    lacksQuests: quests.isError,
  };
}

/** The view as it was with other counts, for an order that stays while the player ticks items. */
export const withItems = (view: HideoutView, items: HideoutLog["items"] | null): HideoutView =>
  items === null ? view : hideoutView({ ...view, log: { ...view.log, items } });
