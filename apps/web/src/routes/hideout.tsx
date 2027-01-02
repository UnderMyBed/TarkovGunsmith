import { createFileRoute } from "@tanstack/react-router";
import { HideoutPage } from "../features/hideout/hideout-page.js";

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

export const Route = createFileRoute("/hideout")({
  /** `upgrade` opens one by its key, and `craft` one by its id. One that isn't there is ignored. */
  validateSearch: ({
    upgrade,
    craft,
  }: Record<string, unknown>): { upgrade?: string; craft?: string } => ({
    ...(text(upgrade) !== undefined && { upgrade: text(upgrade) }),
    ...(text(craft) !== undefined && { craft: text(craft) }),
  }),
  component: HideoutPage,
});
