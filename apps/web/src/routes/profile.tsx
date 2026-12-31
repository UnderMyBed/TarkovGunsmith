import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "../features/profile/profile-page.js";

export const Route = createFileRoute("/profile")({ component: ProfilePage });
