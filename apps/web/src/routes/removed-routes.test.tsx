// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderRoute } from "../test/render-route.js";

afterEach(() => cleanup());

/** `/builder`, and features parked while the site is Builder-only (#210). */
const OLD = [
  "/builder",
  "/calc",
  "/sim",
  "/adc",
  "/aec",
  "/matrix",
  "/data",
  "/charts",
  "/smoke",
] as const;

describe("old addresses lead to your builds", () => {
  it.each(OLD)("%s -> /builds", async (path) => {
    const { router } = await renderRoute(path);

    expect(router.state.location.pathname).toBe("/builds");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Your builds" }),
    ).toBeInTheDocument();
  });
});
