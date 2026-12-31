// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useTrackOnce } from "./track-hooks.js";
import { connectTracking, resetTrackingForTests } from "./track.js";

afterEach(() => resetTrackingForTests());

function sink() {
  const fn = vi.fn();
  connectTracking(fn);
  return fn;
}

describe("useTrackOnce", () => {
  it("sends once, the first time its condition holds", () => {
    const events = sink();
    const { rerender } = renderHook(
      ({ when }) => useTrackOnce(when, "build_loaded", { source: "link" }),
      { initialProps: { when: false } },
    );
    expect(events).not.toHaveBeenCalled();
    rerender({ when: true });
    rerender({ when: false });
    rerender({ when: true });
    expect(events.mock.calls).toEqual([["build_loaded", { source: "link" }]]);
  });
});
