// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PriceGate } from "@tarkov/data";
import { capturedBench } from "../../../test/bench.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { PassingBuild } from "./passing-build.js";
import type { FindBuildRun } from "./use-find-build.js";

/* What the Quest check says about the solver's answer. The search itself is mocked here: it has its
 * own tests, and `e2e/buy-and-quest.spec.ts` runs the real one. */

let run: FindBuildRun;
const asked = vi.fn();
vi.mock("./use-find-build.js", () => ({
  useFindBuild: (input: unknown) => {
    asked(input);
    return run;
  },
}));

let captured: Awaited<ReturnType<typeof capturedBench>>;
beforeAll(async () => {
  captured = await capturedBench(M4A1);
});
beforeEach(() => {
  asked.mockClear();
});
afterEach(cleanup);

const found = (attachments: Readonly<Record<string, string>>, proven = true): FindBuildRun => ({
  state: "done",
  result: { ok: true, attachments, proven },
});

function show(
  next: FindBuildRun,
  { gate = null as PriceGate, prices = "ready", onOpen = vi.fn(() => true) } = {},
) {
  run = next;
  const { container } = render(
    <PassingBuild
      build={{ weaponId: M4A1, parts: [], partTypes: [], limits: [] }}
      partTypes={{}}
      builder={
        {
          gate,
          weaponPresets: captured.presets,
          prices: { state: prices },
        } as unknown as UseBuilderStateResult
      }
      bench={captured.bench}
      onOpen={onOpen}
    />,
  );
  return { onOpen, text: container.textContent };
}

describe("PassingBuild", () => {
  it("waits for the prices before it asks", () => {
    expect(show({ state: "running" }, { prices: "loading" }).text).toBe(
      "Looking for a build that passes…",
    );
    expect(asked).toHaveBeenCalledWith(null);
    cleanup();
    show({ state: "running" });
    expect(asked).toHaveBeenLastCalledWith(expect.objectContaining({ needs: [], limits: [] }));
  });

  it("says none can only when that is proven", () => {
    expect(show({ state: "done", result: { ok: false, reason: "none" } }).text).toBe(
      "No build of this gun can pass this quest.",
    );
    cleanup();
    expect(show({ state: "done", result: { ok: false, reason: "not-found" } }).text).toBe(
      "We couldn’t find a build that passes. There may still be one.",
    );
  });

  it("offers to try again when the search broke", () => {
    const retry = vi.fn();
    show({ state: "error", retry });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });

  it("says what the build costs, how to buy it, and what that leaves out", () => {
    const { text } = show(found(M4A1_24), { gate: LL2_PROFILE });
    expect(screen.getByRole("heading").textContent).toMatch(/^A build that passes, for ₽[\d,]+$/);
    expect(text).toContain("You can't buy the PMAG D60 yet. The price leaves it out.");
    expect(text).not.toContain("cheaper");
    cleanup();

    const preset = captured.presets.find((p) => !p.isDefault)!;
    expect(show(found(preset.attachments, false), { prices: "error" }).text).toMatch(
      /^A build that passes.*There may be a cheaper one\. Your own build stays as it is\./,
    );
  });

  it("opens it once, and says so when the browser won't store it", () => {
    const onOpen = vi.fn(() => false);
    show(found({}), { onOpen });
    const open = screen.getByRole("button", { name: "Open it as a new build" });
    fireEvent.click(open);
    expect(screen.getByRole("alert")).toHaveTextContent("didn't let us save the build");
    onOpen.mockReturnValue(true);
    fireEvent.click(open);
    fireEvent.click(open);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith({});
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
