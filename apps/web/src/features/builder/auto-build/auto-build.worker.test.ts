import { afterEach, describe, expect, it, vi } from "vitest";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";
import { startAutoBuildWorker } from "./auto-build-worker.js";

const none = { ok: false, reason: "no-valid-combinations", message: "" };
vi.mock("@tarkov/optimizer", () => ({ optimize: () => none, leastRecoil: () => () => none }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the Auto build worker", () => {
  it("is started as a module worker", () => {
    const made: { url: string; options: WorkerOptions | undefined }[] = [];
    vi.stubGlobal(
      "Worker",
      class {
        constructor(url: URL, options?: WorkerOptions) {
          made.push({ url: String(url), options });
        }
      },
    );
    startAutoBuildWorker();
    expect(made).toHaveLength(1);
    expect(made[0]!.url).toMatch(/\/auto-build\.worker\.ts$/);
    expect(made[0]!.options).toEqual({ type: "module" });
  });

  it("answers a request goal by goal, and one it cannot read", async () => {
    const posted: AutoBuildReply[] = [];
    const scope: {
      onmessage: ((event: { data: AutoBuildRequest }) => void) | null;
      onmessageerror: (() => void) | null;
      postMessage: (reply: AutoBuildReply) => void;
    } = { onmessage: null, onmessageerror: null, postMessage: (reply) => posted.push(reply) };
    vi.stubGlobal("self", scope);
    await import("./auto-build.worker.js");
    scope.onmessage?.({
      data: { input: { constraints: {} }, answered: [] } as unknown as AutoBuildRequest,
    });
    expect(posted).toEqual([
      { type: "answer", goal: { type: "blend", recoilWeight: 0.9995 }, result: none },
      { type: "done" },
    ]);
    scope.onmessageerror?.();
    expect(posted[2]).toEqual({ type: "error", message: "The build could not be read." });
  });
});
