// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { AutoOptionsForm } from "./auto-options-form.js";
import { MAX_KEPT, type AutoOptions } from "./auto-options.js";
import type { AutoOptionsState } from "./use-auto-options.js";

afterEach(cleanup);

const part = (id: string) => ({ id, shortName: id, name: `Part ${id}` });

/** The form with these options set, on a gun that takes `count` parts: p0, p1 and so on. */
function setup(over: Partial<AutoOptions>, count: number, magazines: readonly number[] = [30]) {
  const options: AutoOptions = {
    suppressor: false,
    light: false,
    foregrip: false,
    sight: "none",
    magazine: null,
    budgetText: "",
    onlyBuyable: true,
    keep: [],
    leaveOut: [],
    ...over,
  };
  const change = vi.fn<AutoOptionsState["change"]>();
  const auto = {
    options,
    change,
    offered: {
      suppressor: false,
      light: false,
      foregrip: false,
      sights: ["irons"],
      magazines,
      anyMagazine: true,
    },
    reachable: Array.from({ length: count }, (_, i) => part(`p${i}`)),
    budget: null,
    budgetUnread: false,
    pricesReady: true,
  } as unknown as AutoOptionsState;
  const builder = {
    gate: null,
    locked: [],
    attachments: {},
    prices: { state: "ready", asOf: "" },
  } as unknown as UseBuilderStateResult;
  render(<AutoOptionsForm auto={auto} builder={builder} nameOf={(id) => id} />);
  return { user: userEvent.setup(), change, options };
}
const ids = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);

describe("AutoOptionsForm", () => {
  it("sums up what was asked for only while the options are folded away", async () => {
    const { user } = setup({ suppressor: true }, 0);
    const card = within(screen.getByRole("region", { name: "What you asked for" }));
    expect(card.getByRole("heading", { name: "Must have" })).toBeInTheDocument();
    expect(card.getByText("Suppressor")).toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Change" }));
    expect(card.getByRole("heading", { name: "Your options" })).toBeInTheDocument();
    expect(card.queryByText("Suppressor")).not.toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Done" }));
    expect(card.getByText("Suppressor")).toBeInTheDocument();
  });

  it("keeps no more parts than it can search with, and says why", async () => {
    const { user, change, options } = setup({ keep: ids(MAX_KEPT) }, MAX_KEPT + 1);
    expect(
      screen.getByText(`You can keep ${MAX_KEPT} parts at most. Remove one to keep another.`),
    ).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), `p${MAX_KEPT}`);
    expect(screen.getByRole("button", { name: `Keep p${MAX_KEPT}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Leave out p${MAX_KEPT}` })).toBeEnabled();
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "p11");
    await user.click(screen.getByRole("button", { name: "Keep p11" }));
    expect(change.mock.calls[0]![0](options).keep).toHaveLength(MAX_KEPT - 1);
  });

  it("chooses nothing for a sight or magazine that is not asked for", async () => {
    const { user, change, options } = setup({}, 0);
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    await user.click(screen.getAllByRole("radio", { name: "Any" })[0]!);
    expect(change.mock.calls[0]![0](options).sight).toBe("any");
  });

  it("lets a gun with small magazines only be asked for one again", async () => {
    const { user, change, options } = setup({}, 0, []);
    const magazine = screen.getByRole("group", { name: "Magazine, at least" });
    await user.click(within(magazine).getByRole("radio", { name: "Any" }));
    expect(change.mock.calls[0]![0](options).magazine).toBe(0);
    cleanup();
    setup({ magazine: 0 }, 0, []);
    expect(screen.queryByRole("group", { name: "Magazine, at least" })).not.toBeInTheDocument();
  });

  it("says when a search finds nothing, and how many more there are", async () => {
    const { user } = setup({}, 20);
    await user.type(screen.getByRole("searchbox"), "part");
    expect(screen.getByRole("status")).toHaveTextContent("20 parts found");
    expect(screen.getByText("12 more. Type more of the name to find one.")).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), " zzz");
    expect(screen.getByText("No part this gun takes matches.")).toBeInTheDocument();
  });
});
