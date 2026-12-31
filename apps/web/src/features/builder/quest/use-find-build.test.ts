// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { FindBuildInput } from "@tarkov/optimizer";
import { answerFindBuild, UNREADABLE_REQUEST, type FindBuildReply } from "./find-build-protocol.js";
import { startFindBuildWorker, useFindBuild, type FindBuildWorker } from "./use-find-build.js";

vi.mock("@tarkov/optimizer", () => ({ findBuild: () => ({ ok: false, reason: "none" }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const inputOf = (timeoutMs: number) => ({ timeoutMs }) as unknown as FindBuildInput;
const NONE: FindBuildReply = { type: "answer", result: { ok: false, reason: "none" } };

/** A worker the test drives by hand. */
function fakeWorker() {
  const worker = {
    onmessage: null as ((event: MessageEvent<FindBuildReply>) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    onmessageerror: null as (() => void) | null,
    terminate: vi.fn(),
    postMessage: vi.fn(),
    reply: (data: FindBuildReply) => worker.onmessage?.({ data } as MessageEvent<FindBuildReply>),
  };
  return worker;
}

function setup(input: FindBuildInput | null, ...workers: ReturnType<typeof fakeWorker>[]) {
  const queue = [...workers];
  const start = vi.fn(() => queue.shift()! as unknown as FindBuildWorker);
  const hook = renderHook((props) => useFindBuild(props.input, start), {
    initialProps: { input },
  });
  return { ...hook, start };
}

describe("useFindBuild", () => {
  it("asks once, and keeps the answer for as long as the question stands", () => {
    const worker = fakeWorker();
    const input = inputOf(1);
    const { result, rerender, start } = setup(input, worker);
    expect(result.current).toEqual({ state: "running" });
    expect(worker.postMessage).toHaveBeenCalledWith(input);
    act(() => worker.reply(NONE));
    expect(result.current).toEqual({ state: "done", result: { ok: false, reason: "none" } });
    expect(worker.terminate).toHaveBeenCalled();
    rerender({ input });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("keeps the last answer until the next is in", () => {
    const [first, second] = [fakeWorker(), fakeWorker()];
    const { result, rerender } = setup(inputOf(1), first, second);
    act(() => first.reply(NONE));
    rerender({ input: inputOf(2) });
    expect(second.postMessage).toHaveBeenCalled();
    expect(result.current).toMatchObject({ state: "done", result: { reason: "none" } });
    act(() => second.reply({ type: "answer", result: { ok: false, reason: "not-found" } }));
    expect(result.current).toMatchObject({ state: "done", result: { reason: "not-found" } });
  });

  it("asks nothing yet with nothing to ask", () => {
    const { result, start } = setup(null);
    expect(result.current).toEqual({ state: "running" });
    expect(start).not.toHaveBeenCalled();
  });

  it("drops a search the question has moved on from, and one the page left", () => {
    const [first, second] = [fakeWorker(), fakeWorker()];
    const { rerender, unmount, result } = setup(inputOf(1), first, second);
    rerender({ input: inputOf(2) });
    expect(first.terminate).toHaveBeenCalled();
    expect(result.current).toEqual({ state: "running" });
    unmount();
    expect(second.terminate).toHaveBeenCalled();
  });

  it("says when the worker breaks, however it does, and tries again when asked", () => {
    const event = { message: "boom", preventDefault: vi.fn() };
    for (const breakIt of [
      (w: ReturnType<typeof fakeWorker>) => w.onerror?.(event as unknown as ErrorEvent),
      (w: ReturnType<typeof fakeWorker>) => w.onmessageerror?.(),
      (w: ReturnType<typeof fakeWorker>) => w.reply(UNREADABLE_REQUEST),
    ]) {
      const [broken, next] = [fakeWorker(), fakeWorker()];
      const { result } = setup(inputOf(1), broken, next);
      act(() => breakIt(broken));
      const run = result.current;
      if (run.state !== "error") throw new Error(`it is ${run.state}`);
      act(() => run.retry());
      expect(result.current).toEqual({ state: "running" });
      act(() => next.reply(NONE));
      expect(result.current.state).toBe("done");
    }
    const refusing = fakeWorker();
    refusing.postMessage.mockImplementation(() => {
      throw new DOMException("no clone", "DataCloneError");
    });
    expect(setup(inputOf(1), refusing).result.current.state).toBe("error");
  });
});

describe("the worker", () => {
  it("is started as a module worker", () => {
    const made: [string, WorkerOptions | undefined][] = [];
    vi.stubGlobal(
      "Worker",
      class {
        constructor(url: URL, options?: WorkerOptions) {
          made.push([String(url), options]);
        }
      },
    );
    startFindBuildWorker();
    expect(made).toEqual([[expect.stringMatching(/\/find-build\.worker\.ts/), { type: "module" }]]);
  });

  it("answers what it is asked, and what it can't read", async () => {
    const posted: FindBuildReply[] = [];
    const scope = {
      onmessage: null as ((event: { data: FindBuildInput }) => void) | null,
      onmessageerror: null as (() => void) | null,
      postMessage: (reply: FindBuildReply) => posted.push(reply),
    };
    vi.stubGlobal("self", scope);
    await import("./find-build.worker.js");
    scope.onmessage?.({ data: inputOf(1) });
    scope.onmessageerror?.();
    expect(posted).toEqual([NONE, UNREADABLE_REQUEST]);
  });

  it("answers with the reason when the solver throws", () => {
    const thrown = (value: unknown) =>
      answerFindBuild(inputOf(1), () => {
        throw value;
      });
    expect(thrown(new Error("a cycle"))).toEqual({ type: "error", message: "a cycle" });
    expect(thrown("a cycle")).toEqual({ type: "error", message: "a cycle" });
  });
});
