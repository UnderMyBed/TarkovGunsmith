// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { OptimizationResult } from "@tarkov/optimizer";
import { connectTracking, resetTrackingForTests } from "../../../observability/track.js";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";
import type { AutoBuildWorker } from "./auto-build-worker.js";
import type { AutoBuildInput, AutoGoal } from "./goals.js";
import { useAutoBuild } from "./use-auto-build.js";

afterEach(() => {
  cleanup();
  resetTrackingForTests();
});

/** A worker the test drives by hand: it records what it is sent and whether it was stopped. */
function fakeWorker(post: (request: AutoBuildRequest) => void = () => {}) {
  const worker = {
    onmessage: null as ((event: MessageEvent<AutoBuildReply>) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    onmessageerror: null as ((event: MessageEvent) => void) | null,
    terminate: vi.fn(),
    postMessage: vi.fn(post),
    reply(data: AutoBuildReply) {
      worker.onmessage?.({ data } as MessageEvent<AutoBuildReply>);
    },
  };
  return worker;
}

const inputOf = (timeoutMs: number) => ({ timeoutMs }) as unknown as AutoBuildInput;
const timeout: OptimizationResult = { ok: false, reason: "timeout" };
const GOALS: readonly AutoGoal[] = [
  { type: "blend", recoilWeight: 0.9995 },
  { type: "level", minErgonomics: 20 },
];
const answer = (at: number): AutoBuildReply => ({
  type: "answer",
  goal: GOALS[at]!,
  result: timeout,
});

function setup(...workers: ReturnType<typeof fakeWorker>[]) {
  const queue = [...workers];
  const start = vi.fn(() => queue.shift()! as unknown as AutoBuildWorker);
  const first = inputOf(1);
  const initialProps: { input: AutoBuildInput | null; open: boolean } = {
    input: first,
    open: true,
  };
  const hook = renderHook(({ input, open }) => useAutoBuild(input, open, start), { initialProps });
  return { ...hook, start, first };
}

describe("useAutoBuild", () => {
  it("sends the input, and shows each answer as it comes", () => {
    const worker = fakeWorker();
    const { result, first } = setup(worker);
    expect(worker.postMessage).toHaveBeenCalledWith({ input: first, answered: [] });
    expect(result.current).toMatchObject({ answers: [], done: false });
    act(() => worker.reply(answer(0)));
    act(() => worker.reply(answer(1)));
    expect(result.current.answers.map((a) => a.goal)).toEqual(GOALS);
    expect(result.current.done).toBe(false);
    act(() => worker.reply({ type: "done" }));
    expect(result.current).toMatchObject({ done: true, error: null });
    expect(result.current.answers).toHaveLength(2);
    expect(worker.terminate).toHaveBeenCalled();
  });

  it("asks nothing while closed or with nothing to ask, and nothing twice", () => {
    const worker = fakeWorker();
    const { result, rerender, start, first } = setup(worker);
    act(() => worker.reply(answer(0)));
    act(() => worker.reply({ type: "done" }));
    rerender({ input: first, open: false });
    rerender({ input: first, open: true });
    expect(start).toHaveBeenCalledTimes(1);
    expect(result.current.answers).toHaveLength(1);
    rerender({ input: null, open: true });
    rerender({ input: inputOf(2), open: false });
    expect(start).toHaveBeenCalledTimes(1);
    expect(result.current.answers).toEqual([]);
  });

  it("hands over what it has when it is closed part way and opened again", () => {
    const [first, second] = [fakeWorker(), fakeWorker()];
    const { result, rerender, first: input } = setup(first, second);
    act(() => first.reply(answer(0)));
    rerender({ input, open: false });
    rerender({ input, open: true });
    expect(result.current.answers).toHaveLength(1);
    expect(second.postMessage).toHaveBeenCalledWith({
      input,
      answered: [{ goal: GOALS[0], result: timeout }],
    });
    act(() => second.reply(answer(1)));
    expect(result.current.answers.map((a) => a.goal)).toEqual(GOALS);
  });

  it("stops for new limits, ignoring what the old worker still says", () => {
    const sink = vi.fn();
    connectTracking(sink);
    const old = fakeWorker();
    const next = fakeWorker();
    const { result, rerender } = setup(old, next);
    act(() => old.reply(answer(0)));
    rerender({ input: inputOf(2), open: true });
    expect(old.terminate).toHaveBeenCalled();
    act(() => old.reply(answer(1)));
    act(() => old.onmessageerror?.({} as MessageEvent));
    expect(result.current).toMatchObject({ answers: [], done: false, error: null });
    act(() => next.reply(answer(0)));
    expect(result.current.answers).toHaveLength(1);
    expect(sink.mock.calls.map((c) => (c[1] as { outcome: string }).outcome)).toEqual([
      "abandoned",
    ]);
  });

  it("reports a worker that crashes, says it failed, or cannot be read, and tries again", () => {
    const [crashed, failed, garbled] = [fakeWorker(), fakeWorker(), fakeWorker()];
    const { result, start } = setup(crashed, failed, garbled, fakeWorker());
    const preventDefault = vi.fn();
    act(() => crashed.onerror?.({ message: "", preventDefault } as unknown as ErrorEvent));
    expect(preventDefault).toHaveBeenCalled();
    expect(result.current).toMatchObject({ done: true, error: "The solver did not start." });
    act(() => result.current.retry());
    act(() => failed.reply({ type: "error", message: "boom" }));
    expect(result.current.error).toBe("boom");
    act(() => result.current.retry());
    act(() => garbled.onmessageerror?.({} as MessageEvent));
    expect(result.current.error).toBe("The solver's reply could not be read.");
    act(() => result.current.retry());
    expect(result.current).toMatchObject({ done: false, error: null });
    expect(start).toHaveBeenCalledTimes(4);
  });

  it("reports a worker that cannot start, or cannot be sent the build", () => {
    const blocked = renderHook(() =>
      useAutoBuild(FIXED, true, () => {
        throw new Error("blocked by policy");
      }),
    );
    expect(blocked.result.current.error).toBe("blocked by policy");
    const refusing = fakeWorker(() => {
      throw new DOMException("could not be cloned", "DataCloneError");
    });
    expect(setup(refusing).result.current.error).toBe("could not be cloned");
    expect(refusing.terminate).toHaveBeenCalled();
  });
});

const FIXED = inputOf(3);
