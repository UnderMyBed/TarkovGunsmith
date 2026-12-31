import { findBuild, type FindBuildInput, type FindBuildResult } from "@tarkov/optimizer";

/** What the worker posts back: one answer, or why there is none. */
export type FindBuildReply =
  | { readonly type: "answer"; readonly result: FindBuildResult }
  | { readonly type: "error"; readonly message: string };

export function answerFindBuild(
  input: FindBuildInput,
  solve: typeof findBuild = findBuild,
): FindBuildReply {
  try {
    return { type: "answer", result: solve(input) };
  } catch (error) {
    // A slot graph with a cycle or a broken record: `findBuild` throws.
    return { type: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

/** The reply to a request the worker could not read. */
export const UNREADABLE_REQUEST: FindBuildReply = {
  type: "error",
  message: "The build could not be read.",
};
