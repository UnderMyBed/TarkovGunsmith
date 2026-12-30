import { describe, expect, it, vi } from "vitest";

// `initRenderer` — the explicit init entrypoint Cloudflare Pages Functions call with
// bundler-supplied wasm modules — shares render.ts's module-scoped `rendererReady` promise with
// the Node auto-init path that render.test.ts's real renders take. `@resvg/resvg-wasm`'s real
// `initWasm` can run only once per process ("Already initialized"), and neither a separate test
// file nor `vi.resetModules()` resets that, since the state lives inside the wasm-bindgen glue.
// render.test.ts needs that one real init, so both engines are mocked here.
vi.mock("@resvg/resvg-wasm", () => ({
  initWasm: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("satori/standalone", () => ({
  default: vi.fn(),
  init: vi.fn().mockResolvedValue(undefined),
}));

describe("initRenderer", () => {
  it("hands each engine its own wasm, once, however often it is called", async () => {
    const { initRenderer } = await import("./render.js");
    const { initWasm } = await import("@resvg/resvg-wasm");
    const { init: initLayout } = await import("satori/standalone");

    const resvg = new Uint8Array([0]).buffer;
    const layout = new Uint8Array([1]).buffer;
    await initRenderer({ resvg, layout });
    await initRenderer({ resvg, layout });

    expect(initWasm).toHaveBeenCalledTimes(1);
    expect(initWasm).toHaveBeenCalledWith(resvg);
    expect(initLayout).toHaveBeenCalledTimes(1);
    expect(initLayout).toHaveBeenCalledWith(layout);
  });
});
