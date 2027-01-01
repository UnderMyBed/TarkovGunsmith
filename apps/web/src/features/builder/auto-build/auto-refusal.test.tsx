// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { AutoOptions } from "./auto-options.js";
import { AutoRefusal } from "./auto-refusal.js";
import type { AutoFailure } from "./auto-text.js";
import type { AutoOptionsState } from "./use-auto-options.js";

afterEach(cleanup);

/** What a refusal says first, with these options and a limit of ₽1,000 unless `budget` says other. */
function said(
  failure: Partial<AutoFailure>,
  {
    asks = 0,
    locks = 0,
    budget = 1000,
    ...options
  }: Partial<AutoOptions> & { asks?: number; locks?: number; budget?: number | null } = {},
) {
  const ask = { label: "a suppressor", ids: new Set<string>(), clear: (o: AutoOptions) => o };
  const auto = {
    asks: Array.from({ length: asks }, () => ask),
    budget,
    options: { sight: "none", leaveOut: [], onlyBuyable: false, ...options },
  } as unknown as AutoOptionsState;
  render(
    <AutoRefusal
      failure={failure as AutoFailure}
      auto={auto}
      hasProfile={false}
      locks={locks}
      nameAt={() => "A2"}
      dispatch={() => {}}
      onActed={() => {}}
    />,
  );
  const text = screen.getByRole("alert").firstChild!.textContent;
  cleanup();
  return text;
}

it("says what a limit is too low for", () => {
  const over = { reason: "infeasible-budget", cause: "over-budget", message: "budget" } as const;
  const leaveOut = ["a"];
  expect(said(over)).toBe("No build fits your ₽1,000 limit.");
  expect(said(over, { leaveOut })).toBe(
    "No build without the parts you left out fits your ₽1,000 limit.",
  );
  for (const asked of [{ asks: 1 }, { locks: 1 }, { asks: 1, leaveOut }])
    expect(said(over, asked)).toBe(
      "No build with everything you asked for fits your ₽1,000 limit.",
    );
});

it("says when no price is known to hold to a limit", () => {
  const unpriced = { reason: "infeasible-budget", cause: "unpriced", message: "budget" } as const;
  expect(said(unpriced, { asks: 1 })).toBe(
    "No complete build has a known price, so none can be shown to fit your ₽1,000 limit.",
  );
});

it("says which builds a lock can't stand in", () => {
  const lock = { reason: "lock-conflict", paths: ["a"], alone: true, message: "" } as const;
  const none = { locks: 1, budget: null };
  expect(said(lock, none)).toBe("No complete build keeps every part you locked.");
  expect(said(lock, { ...none, leaveOut: ["a"] })).toBe(
    "No complete build without the parts you left out keeps every part you locked.",
  );
  expect(said(lock, { ...none, asks: 1, leaveOut: ["a"] })).toBe(
    "No complete build with everything else you asked for keeps every part you locked.",
  );
  expect(said(lock, { locks: 1, asks: 1 })).toBe(
    "No complete build with a known price and with everything else you asked for keeps every part you locked.",
  );
});
