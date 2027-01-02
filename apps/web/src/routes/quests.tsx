import { createFileRoute } from "@tanstack/react-router";
import { QuestsPage } from "../features/quests/quests-page.js";

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

export const Route = createFileRoute("/quests")({
  /** `quest` opens that quest, and `map` picks a map. One that isn't there is ignored. */
  validateSearch: ({ quest, map }: Record<string, unknown>): { quest?: string; map?: string } => ({
    ...(text(quest) !== undefined && { quest: text(quest) }),
    ...(text(map) !== undefined && { map: text(map) }),
  }),
  component: QuestsPage,
});
