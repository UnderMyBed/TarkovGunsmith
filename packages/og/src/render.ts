import satori, { init as initLayout, type SatoriOptions } from "satori/standalone";
import { Resvg, initWasm } from "@resvg/resvg-wasm";

type SatoriFont = NonNullable<SatoriOptions["fonts"]>[number];

/** The two wasm binaries a render needs, as a bundler module binding or as bytes. */
export interface RendererWasm {
  /** `@resvg/resvg-wasm/index_bg.wasm`: SVG → PNG. */
  resvg: WebAssembly.Module | ArrayBuffer | Uint8Array<ArrayBuffer>;
  /** `satori/layout.wasm`: layout and text shaping. Must come from the installed satori. */
  layout: WebAssembly.Module | ArrayBuffer | Uint8Array<ArrayBuffer>;
}

let rendererReady: Promise<void> | null = null;

async function loadWasm(wasm: RendererWasm): Promise<void> {
  await Promise.all([initWasm(wasm.resvg), initLayout(wasm.layout)]);
}

/**
 * Explicitly initialize both wasm engines. Use from Cloudflare Pages Functions, where the
 * binaries are imported by the bundler as module bindings: Workers refuse to compile wasm from
 * bytes at runtime, which is also why this package uses `satori/standalone` and not `satori`,
 * whose build compiles an inlined copy. Idempotent — safe to call many times.
 */
export function initRenderer(wasm: RendererWasm): Promise<void> {
  rendererReady ??= loadWasm(wasm);
  return rendererReady;
}

/**
 * Node-only fallback: resolve the wasm files via createRequire and read their bytes. The native
 * wasm-ESM loader can't instantiate resvg-wasm (its wbg imports aren't npm-resolvable).
 */
async function loadWasmNode(): Promise<void> {
  const { createRequire } = await import("node:module");
  const { readFile } = await import("node:fs/promises");
  const req = createRequire(import.meta.url);
  const [resvg, layout] = await Promise.all([
    readFile(req.resolve("@resvg/resvg-wasm/index_bg.wasm")),
    readFile(req.resolve("satori/layout.wasm")),
  ]);
  await loadWasm({ resvg, layout });
}

export interface RenderOptions {
  width: number;
  height: number;
}

/**
 * Render satori JSX → SVG → PNG. Cold start pays one wasm init per isolate.
 *
 * In CF Pages Functions: call `initRenderer({ resvg, layout })` once at Function
 * startup so `renderPng` skips the Node auto-init path.
 *
 * In Node (vitest, scripts): `renderPng` auto-initializes via `fs.readFile`.
 */
export async function renderPng(
  jsx: Parameters<typeof satori>[0],
  fonts: SatoriFont[],
  opts: RenderOptions,
): Promise<Uint8Array> {
  rendererReady ??= loadWasmNode();
  await rendererReady;
  const svg = await satori(jsx, { width: opts.width, height: opts.height, fonts });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: opts.width } });
  return resvg.render().asPng();
}
