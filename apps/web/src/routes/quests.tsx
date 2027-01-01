import { createFileRoute } from "@tanstack/react-router";
import { QuestsPage } from "../features/quests/quests-page.js";

export const Route = createFileRoute("/quests")({ component: QuestsPage });
