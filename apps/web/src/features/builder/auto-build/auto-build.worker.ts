/**
 * The Auto build Web Worker: solves every goal off the main thread, so the page stays responsive
 * and a change of limits can stop it by terminating the worker.
 *
 * The main thread posts the whole input it already holds, so the worker fetches and parses
 * nothing. The logic is `answerAutoBuild` in `auto-build-protocol.ts`, tested there; this file is
 * the thread boundary only.
 */
import {
  answerAutoBuild,
  UNREADABLE_REQUEST,
  type AutoBuildReply,
  type AutoBuildRequest,
} from "./auto-build-protocol.js";

/** The worker global, as far as this file uses it. The app's `lib` is DOM, not WebWorker. */
interface AutoBuildWorkerScope {
  onmessage: ((event: MessageEvent<AutoBuildRequest>) => void) | null;
  onmessageerror: (() => void) | null;
  postMessage(reply: AutoBuildReply): void;
}

const scope = self as unknown as AutoBuildWorkerScope;

scope.onmessage = (event) => {
  answerAutoBuild(event.data, (reply) => scope.postMessage(reply));
};

// A request that cannot be deserialised never reaches onmessage: answer it, or the page waits.
scope.onmessageerror = () => scope.postMessage(UNREADABLE_REQUEST);
