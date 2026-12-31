import { useEffect, useState } from "react";
import type { FindBuildInput, FindBuildResult } from "@tarkov/optimizer";
import type { FindBuildReply } from "./find-build-protocol.js";

/** The part of a `Worker` `useFindBuild` uses; a real `Worker` is one. */
export type FindBuildWorker = Pick<
  Worker,
  "postMessage" | "terminate" | "onmessage" | "onerror" | "onmessageerror"
>;

/** Start a fresh worker (`find-build.worker.ts`). */
export function startFindBuildWorker(): FindBuildWorker {
  return new Worker(new URL("./find-build.worker.ts", import.meta.url), { type: "module" });
}

export type FindBuildRun =
  | { readonly state: "running" }
  | { readonly state: "done"; readonly result: FindBuildResult }
  | { readonly state: "error"; readonly retry: () => void };

/**
 * Looks for a build in a Web Worker, once per `input`, whose identity is what counts as a change.
 * `null` asks nothing. A new input, or leaving the page, stops the search going. The last answer
 * stands until the next one is in: live prices arrive after the page, and only change what a
 * build costs. For another quest or gun, use another instance.
 */
export function useFindBuild(
  input: FindBuildInput | null,
  start: () => FindBuildWorker = startFindBuildWorker,
): FindBuildRun {
  const [held, setHeld] = useState<{ input: FindBuildInput; reply: FindBuildReply } | null>(null);
  const current = held !== null && held.input === input;
  const wanted = current ? null : input;

  useEffect(() => {
    if (wanted === null) return;
    let worker: FindBuildWorker | null = null;
    const end = (answer: FindBuildReply) => {
      worker?.terminate();
      worker = null;
      setHeld({ input: wanted, reply: answer });
    };
    const fail = (message: string) => end({ type: "error", message });
    const begin = () => {
      try {
        worker = start();
        worker.onmessage = (event: MessageEvent<FindBuildReply>) => end(event.data);
        worker.onerror = (event: ErrorEvent) => {
          event.preventDefault();
          fail(event.message);
        };
        worker.onmessageerror = () => fail("The solver's reply could not be read.");
        worker.postMessage(wanted);
      } catch (error) {
        fail(String(error));
      }
    };
    begin();
    return () => worker?.terminate();
  }, [wanted, start]);

  if (held?.reply.type === "answer") return { state: "done", result: held.reply.result };
  if (!current) return { state: "running" };
  return { state: "error", retry: () => setHeld(null) };
}
