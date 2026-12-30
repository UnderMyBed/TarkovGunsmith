import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderPng } from "./render.js";
import { loadFonts } from "./fonts.js";

function trivialJsx(children: string) {
  return createElement(
    "div",
    {
      style: {
        width: 100,
        height: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#000",
        color: "#fff",
        fontFamily: "Chivo",
        fontSize: 16,
      },
    },
    children,
  );
}

describe("renderPng", () => {
  it("produces a PNG from a trivial JSX tree", async () => {
    const fonts = await loadFonts();
    const png = await renderPng(trivialJsx("hi"), fonts, { width: 100, height: 50 });
    expect(png.byteLength).toBeGreaterThan(100);
    expect(png[0]).toBe(0x89);
    expect(png[1]).toBe(0x50);
    expect(png[2]).toBe(0x4e);
    expect(png[3]).toBe(0x47);
  }, 20_000);

  it("skips the Node auto-init on a later call once the renderer is ready", async () => {
    // The test above settled this module's `rendererReady` through the Node cold start. This
    // second call takes the path every render after an isolate's first one does.
    const fonts = await loadFonts();
    const png = await renderPng(trivialJsx("again"), fonts, { width: 100, height: 50 });
    expect(png.byteLength).toBeGreaterThan(100);
  }, 20_000);
});

// `initRenderer`, the explicit CF-Pages-Functions init entrypoint, is covered in
// render-init.test.ts: `@resvg/resvg-wasm`'s real `initWasm` can run only once per process, and
// the real renders above need that one run.
