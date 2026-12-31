import { afterEach, describe, expect, it, vi } from "vitest";
import type { OptimizationResult } from "@tarkov/optimizer";
import {
  PENDING_LIMIT,
  connectTracking,
  autoBuildRunAttrs,
  resetTrackingForTests,
  track,
} from "./track.js";

afterEach(() => resetTrackingForTests());

describe("track", () => {
  it("sends each event with string attributes once Faro is connected", () => {
    const sink = vi.fn();
    connectTracking(sink);
    track("weapon_selected", { weaponId: "5447a9cd4bdc2dbd208b4567" });
    track("build_shared");
    track("optimizer_run", { outcome: "ok", ms: 412, answered: 13, timeouts: 0 });
    expect(sink.mock.calls).toEqual([
      ["weapon_selected", { weaponId: "5447a9cd4bdc2dbd208b4567" }],
      ["build_shared", {}],
      ["optimizer_run", { outcome: "ok", ms: "412", answered: "13", timeouts: "0" }],
    ]);
  });

  it("keeps events sent before Faro loads and delivers them in order when it connects", () => {
    track("build_loaded", { source: "draft" });
    track("compare_opened");
    const sink = vi.fn();
    connectTracking(sink);
    expect(sink.mock.calls).toEqual([
      ["build_loaded", { source: "draft" }],
      ["compare_opened", {}],
    ]);
  });

  it("keeps at most PENDING_LIMIT events before Faro loads", () => {
    for (let i = 0; i < PENDING_LIMIT + 10; i++) track("compare_opened");
    const sink = vi.fn();
    connectTracking(sink);
    expect(sink).toHaveBeenCalledTimes(PENDING_LIMIT);
  });

  it("keeps nothing once Faro is ruled out on this page", () => {
    track("mode_changed", { mode: "progression" });
    connectTracking(null);
    track("mode_changed", { mode: "theorycraft" });
    // A sink connected later (it never is, in the app) sees nothing that was dropped.
    const sink = vi.fn();
    connectTracking(sink);
    expect(sink).not.toHaveBeenCalled();
  });
});

describe("autoBuildRunAttrs", () => {
  const ok = { ok: true } as unknown as OptimizationResult;
  const failure = (reason: string) => ({ ok: false, reason, message: "" }) as OptimizationResult;

  it("is ok when any goal found a build, counting the ones out of time", () => {
    expect(autoBuildRunAttrs([ok, failure("timeout"), ok], "done", 412.6)).toEqual({
      outcome: "ok",
      ms: 413,
      answered: 3,
      timeouts: 1,
    });
    expect(autoBuildRunAttrs([failure("timeout")], "done", 1).outcome).toBe("timeout");
  });

  it.each([
    ["required-slot", "infeasible-required-slot"],
    ["infeasible-budget", "infeasible-budget"],
    ["lock-conflict", "infeasible-lock-conflict"],
  ])("maps the solver's %s to %s", (reason, outcome) => {
    expect(autoBuildRunAttrs([failure("timeout"), failure(reason)], "done", 1).outcome).toBe(
      outcome,
    );
  });

  it("says a run was left, or broke, whatever it had found", () => {
    expect(autoBuildRunAttrs([ok], "abandoned", 5).outcome).toBe("abandoned");
    expect(autoBuildRunAttrs([ok], "error", 5).outcome).toBe("error");
  });
});
