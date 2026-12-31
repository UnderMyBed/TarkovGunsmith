import { createFileRoute } from "@tanstack/react-router";
import { BuildsPage } from "../features/builds/builds-page.js";

export const Route = createFileRoute("/builds/")({ component: BuildsPage });
