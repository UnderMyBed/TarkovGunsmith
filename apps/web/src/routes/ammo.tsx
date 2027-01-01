import { createFileRoute } from "@tanstack/react-router";
import { AmmoPage } from "../features/ammo/ammo-page.js";

export const Route = createFileRoute("/ammo")({ component: AmmoPage });
