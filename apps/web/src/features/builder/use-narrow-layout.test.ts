// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { NARROW_QUERY, useNarrowLayout } from "./use-narrow-layout.js";
import { stubMatchMedia } from "../../test/match-media.js";

afterEach(() => cleanup());

describe("useNarrowLayout", () => {
  it("is false where there is no matchMedia, as in jsdom", () => {
    expect(typeof window.matchMedia).toBe("undefined");
    expect(renderHook(() => useNarrowLayout()).result.current).toBe(false);
  });

  it("reads the narrow query on the first render", () => {
    const media = stubMatchMedia(true);
    try {
      expect(renderHook(() => useNarrowLayout()).result.current).toBe(true);
      expect(media.queries).toContain(NARROW_QUERY);
      // The query the stylesheet's max-lg: compiles to, not the range syntax older Safari lacks.
      expect(NARROW_QUERY).toBe("not all and (min-width: 64rem)");
    } finally {
      media.restore();
    }
  });

  it("follows the query as the window crosses the breakpoint", () => {
    const media = stubMatchMedia(false);
    try {
      const { result } = renderHook(() => useNarrowLayout());
      expect(result.current).toBe(false);
      act(() => media.set(true));
      expect(result.current).toBe(true);
      act(() => media.set(false));
      expect(result.current).toBe(false);
    } finally {
      media.restore();
    }
  });
});
