// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { AutoOptions } from "./auto-options.js";
import { AutoRefusal } from "./auto-refusal.js";
import type { AutoFailure } from "./auto-text.js";
import type { AutoOptionsState } from "./use-auto-options.js";

afterEach(cleanup);

interface Given extends Partial<AutoOptions> {
  asks?: number;
  locks?: number;
  budget?: number | null;
}

/** A refusal with these options and no limit, read by a player who has set what they can buy. */
function show(
  failure: Partial<AutoFailure>,
  { asks = 0, locks = 0, budget = null, ...options }: Given = {},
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
      hasProfile
      locks={locks}
      nameAt={() => "A2"}
      dispatch={() => {}}
      onActed={() => {}}
    />,
  );
  const text = screen.getByRole("alert").firstChild!.textContent;
  const buttons = screen.queryAllByRole("button").map((b) => b.textContent);
  cleanup();
  return { text, buttons };
}

const LEFT = { leaveOut: ["a"] };
const LIMIT = { budget: 1000 };
const over = {
  reason: "infeasible-budget",
  cause: "over-budget",
  cheapest: 52_000,
  message: "",
} as const;
const unpriced = { reason: "infeasible-budget", cause: "unpriced", message: "" } as const;
const lock = { reason: "lock-conflict", paths: ["a"], alone: true, message: "" } as const;
const needs = { reason: "needs-conflict", needs: [0], alone: true, locksToo: false } as const;
const excluded = { reason: "excluded-conflict", message: "" } as const;
const clash = { reason: "no-valid-combinations", message: "" } as const;

/** What was asked for, then the sentence with "Only parts I can buy" on, then with it off. */
const SENTENCES: [string, Partial<AutoFailure>, Given, string, string][] = [
  [
    "the gun is over the limit",
    { ...over, of: "gun" },
    { ...LIMIT, asks: 1 },
    "The gun alone costs you ₽52,000, over your ₽1,000 limit.",
    "The gun alone costs ₽52,000, over your ₽1,000 limit.",
  ],
  [
    "any build is over the limit",
    { ...over, of: "build" },
    LIMIT,
    "The cheapest build you can buy costs ₽52,000, over your ₽1,000 limit.",
    "The cheapest build costs ₽52,000, over your ₽1,000 limit.",
  ],
  [
    "a build with what was asked for is over the limit",
    { ...over, of: "build" },
    { ...LIMIT, ...LEFT, asks: 1 },
    "The cheapest build you can buy with everything you asked for costs ₽52,000, over your ₽1,000 limit.",
    "The cheapest build with everything you asked for costs ₽52,000, over your ₽1,000 limit.",
  ],
  [
    "a build with the locked parts is over the limit",
    { ...over, of: "build" },
    { ...LIMIT, locks: 1 },
    "The cheapest build you can buy with everything you asked for costs ₽52,000, over your ₽1,000 limit.",
    "The cheapest build with everything you asked for costs ₽52,000, over your ₽1,000 limit.",
  ],
  [
    "a build without the parts left out is over the limit",
    { ...over, of: "build" },
    { ...LIMIT, ...LEFT },
    "Without the parts you left out, the cheapest build you can buy costs ₽52,000, over your ₽1,000 limit.",
    "Without the parts you left out, the cheapest build costs ₽52,000, over your ₽1,000 limit.",
  ],
  [
    "no price is known",
    unpriced,
    { ...LIMIT, asks: 1 },
    "No complete build you can buy has a known price, so none can be shown to fit your ₽1,000 limit.",
    "No complete build has a known price, so none can be shown to fit your ₽1,000 limit.",
  ],
  [
    "a lock stops every build",
    lock,
    { locks: 1 },
    "No complete build you can buy keeps every part you locked.",
    "No complete build keeps every part you locked.",
  ],
  [
    "a lock stops what else was asked for",
    lock,
    { ...LEFT, locks: 1, asks: 1 },
    "No complete build you can buy has everything else you asked for and keeps every part you locked.",
    "No complete build has everything else you asked for and keeps every part you locked.",
  ],
  [
    "a lock needs a part left out",
    lock,
    { ...LEFT, locks: 1 },
    "Without the parts you left out, no complete build you can buy keeps every part you locked.",
    "Without the parts you left out, no complete build keeps every part you locked.",
  ],
  [
    "a lock stops every build of known price",
    lock,
    { ...LIMIT, locks: 1 },
    "No complete build you can buy at a known price keeps every part you locked.",
    "No complete build with a known price keeps every part you locked.",
  ],
  [
    "the must-haves stop every build",
    needs,
    { asks: 1 },
    "No complete build you can buy has everything you asked for.",
    "No complete build has everything you asked for.",
  ],
  [
    "the must-haves need a part left out",
    needs,
    { ...LEFT, asks: 1 },
    "Without the parts you left out, no complete build you can buy has everything you asked for.",
    "Without the parts you left out, no complete build has everything you asked for.",
  ],
  [
    "the must-haves stop every build of known price",
    needs,
    { ...LIMIT, asks: 1 },
    "No complete build you can buy at a known price has everything you asked for.",
    "No complete build with a known price has everything you asked for.",
  ],
  [
    "a part left out is on every build",
    excluded,
    LEFT,
    "Every complete build you can buy needs a part you left out.",
    "Every complete build needs a part you left out.",
  ],
  [
    "a part left out is on every build of known price",
    excluded,
    { ...LIMIT, ...LEFT },
    "Every complete build you can buy at a known price needs a part you left out.",
    "Every complete build with a known price needs a part you left out.",
  ],
  [
    "every build needs an optic",
    excluded,
    { sight: "irons", asks: 1 },
    "Every complete build you can buy needs an optic, and with iron sights it can have none.",
    "Every complete build needs an optic, and with iron sights it can have none.",
  ],
  [
    "every build needs a part left out or an optic",
    excluded,
    { ...LEFT, sight: "irons", asks: 1 },
    "Every complete build you can buy needs a part you left out or an optic, and with iron sights it can have no optic.",
    "Every complete build needs a part you left out or an optic, and with iron sights it can have no optic.",
  ],
  [
    "no parts go together",
    clash,
    {},
    "Every complete build you can buy has parts that can't be fitted together.",
    "Every complete build has parts that can't be fitted together.",
  ],
];

it.each(SENTENCES)("says what was searched when %s", (_, failure, given, buyable, any) => {
  expect(show(failure, { ...given, onlyBuyable: true }).text).toBe(buyable);
  expect(show(failure, { ...given, onlyBuyable: false }).text).toBe(any);
});

it("offers to clear the limit only where a limit can matter", () => {
  const gone = { reason: "weapon-unavailable", message: "You can't get the M4A1." } as const;
  const slot = { reason: "required-slot", slotPath: "a", message: "Nothing fits." } as const;
  const offered = (failure: Partial<AutoFailure>) =>
    show(failure, { ...LIMIT, asks: 1, onlyBuyable: true }).buttons;
  for (const failure of [gone, slot, clash])
    expect(offered(failure)).toEqual(["Include parts I can't buy"]);
  for (const failure of [{ ...over, of: "gun" } as const, unpriced, lock, needs, excluded])
    expect(offered(failure)).toContain("Clear the spend limit");
});
