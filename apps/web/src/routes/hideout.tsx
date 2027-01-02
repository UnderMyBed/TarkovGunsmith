import { createFileRoute } from "@tanstack/react-router";
import { HideoutPage } from "../features/hideout/hideout-page.js";

export const Route = createFileRoute("/hideout")({ component: HideoutPage });
