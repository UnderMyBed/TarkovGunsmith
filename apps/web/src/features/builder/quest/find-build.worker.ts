/**
 * The Web Worker behind the Quest check's "A build that passes": it can take seconds, so it runs
 * off the main thread. The logic is `answerFindBuild` in `find-build-protocol.ts`; this file is
 * the thread boundary only.
 */
import type { FindBuildInput } from "@tarkov/optimizer";
import { answerFindBuild, UNREADABLE_REQUEST, type FindBuildReply } from "./find-build-protocol.js";

/** The worker global, as far as this file uses it. The app's `lib` is DOM, not WebWorker. */
interface FindBuildWorkerScope {
  onmessage: ((event: MessageEvent<FindBuildInput>) => void) | null;
  onmessageerror: (() => void) | null;
  postMessage(reply: FindBuildReply): void;
}

const scope = self as unknown as FindBuildWorkerScope;

scope.onmessage = (event) => scope.postMessage(answerFindBuild(event.data));

// A request that cannot be deserialised never reaches onmessage: answer it, or the page waits.
scope.onmessageerror = () => scope.postMessage(UNREADABLE_REQUEST);
