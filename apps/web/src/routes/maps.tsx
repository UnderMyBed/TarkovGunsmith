import { createFileRoute } from "@tanstack/react-router";
import { MapsPage } from "../features/maps/maps-page.js";

export const Route = createFileRoute("/maps")({ component: MapsPage });
