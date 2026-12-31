/** The part of a `Worker` `useAutoBuild` uses; a real `Worker` is one. */
export type AutoBuildWorker = Pick<
  Worker,
  "postMessage" | "terminate" | "onmessage" | "onerror" | "onmessageerror"
>;

/** Start a fresh Auto build worker (`auto-build.worker.ts`). */
export function startAutoBuildWorker(): AutoBuildWorker {
  return new Worker(new URL("./auto-build.worker.ts", import.meta.url), { type: "module" });
}
