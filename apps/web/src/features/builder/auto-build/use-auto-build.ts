import { useEffect, useRef, useState } from "react";
import type { OptimizationResult } from "@tarkov/optimizer";
import { autoBuildRunAttrs, track } from "../../../observability/track.js";
import type { AutoBuildReply, AutoBuildRequest } from "./auto-build-protocol.js";
import { startAutoBuildWorker, type AutoBuildWorker } from "./auto-build-worker.js";
import { AUTO_GOALS, type AutoBuildInput, type AutoGoal } from "./goals.js";

export interface AutoAnswer {
  readonly goal: AutoGoal;
  readonly result: OptimizationResult;
}

export interface AutoBuildRun {
  /** What has been answered so far, in the order it was asked. */
  readonly answers: readonly AutoAnswer[];
  /** Whether every answer is in, or none is coming. */
  readonly done: boolean;
  /** Why the run stopped, when it broke. */
  readonly error: string | null;
  /** Ask again, after an error. */
  readonly retry: () => void;
}

type Progress = Omit<AutoBuildRun, "retry">;
const NOTHING_YET: Progress = { answers: [], done: false, error: null };

/**
 * Solves an Auto build in a Web Worker while the panel is open, showing each answer as it is
 * found. A new input stops the run going and starts another; the answers to an input stay for as
 * long as it does, so closing the panel and opening it again asks only what is still unanswered.
 *
 * A worker that fails to start, crashes, or whose reply cannot be read ends the run with the
 * reason: there is no fallback to the main thread, where it would freeze the page.
 *
 * `input` is `null` while there is nothing to solve yet. Its identity is what counts as a change.
 */
export function useAutoBuild(
  input: AutoBuildInput | null,
  open: boolean,
  start: () => AutoBuildWorker = startAutoBuildWorker,
): AutoBuildRun {
  const [held, setHeld] = useState<{ input: AutoBuildInput | null; run: Progress }>({
    input: null,
    run: NOTHING_YET,
  });
  const run = held.input === input ? held.run : NOTHING_YET;
  const wanted = open && input !== null && !run.done;

  // What `input` has been answered so far, for a run that carries on where a closed one stopped.
  const kept = useRef<{ input: AutoBuildInput | null; answers: readonly AutoAnswer[] }>({
    input: null,
    answers: [],
  });

  useEffect(() => {
    if (!wanted) return;
    const before = kept.current.input === input ? kept.current.answers : [];
    const answered = new Set(before.map((a) => JSON.stringify(a.goal)));
    const goals = AUTO_GOALS.filter((goal) => !answered.has(JSON.stringify(goal)));
    const answers: AutoAnswer[] = [];
    const soFar = () => {
      kept.current = { input, answers: [...before, ...answers] };
      return kept.current.answers;
    };
    const startedAt = performance.now();
    let worker: AutoBuildWorker | null = null;
    let ended = false;
    const end = (error: string | null, abandoned = false) => {
      ended = true;
      worker?.terminate();
      track(
        "optimizer_run",
        autoBuildRunAttrs(
          answers.map((a) => a.result),
          abandoned ? "abandoned" : error === null ? "done" : "error",
          performance.now() - startedAt,
        ),
      );
      if (!abandoned) setHeld({ input, run: { answers: soFar(), done: true, error } });
    };
    // A reply already queued when the run ended does not count.
    const live = (act: () => void) => () => {
      if (!ended) act();
    };
    const begin = () => {
      try {
        worker = start();
        worker.onmessage = (event: MessageEvent<AutoBuildReply>) => {
          if (ended) return;
          const reply = event.data;
          if (reply.type === "answer") {
            answers.push({ goal: reply.goal, result: reply.result });
            setHeld({ input, run: { answers: soFar(), done: false, error: null } });
          } else {
            end(reply.type === "error" ? reply.message : null);
          }
        };
        worker.onerror = (event: ErrorEvent) => {
          event.preventDefault();
          live(() => end(event.message || "The solver did not start."))();
        };
        worker.onmessageerror = live(() => end("The solver's reply could not be read."));
        worker.postMessage({ input, goals } satisfies AutoBuildRequest);
      } catch (e) {
        // A DataCloneError is a DOMException, which not every engine makes an Error.
        end(e instanceof Error || e instanceof DOMException ? e.message : String(e));
      }
    };
    begin();
    return () => {
      if (!ended) end(null, true);
    };
  }, [wanted, input, start]);

  return { ...run, retry: () => setHeld({ input: null, run: NOTHING_YET }) };
}
