import { z } from "zod";
import { boughtSchema, isStored, storeBuild, storedBuildSchema } from "./saved-builds.js";

/** Where the Builder kept its one build in progress, and edits to shared builds, before `/builds`. */
const DRAFT_KEY = "tg:builder-draft";
const SHARED_PREFIX = `${DRAFT_KEY}:`;
/** Theorycraft or progression: the profile alone now says what can be bought. */
const MODE_KEY = "tg:builder-mode";

const draftSchema = z.object({
  draft: z.literal(1),
  writtenAt: z.number(),
  build: storedBuildSchema,
  bought: boughtSchema.nullable().catch(null).default(null),
});

/**
 * Turns what the old Builder kept into saved builds: the build in progress, and each shared build
 * with edits. Run once when the site opens. A draft is removed only after its build is stored, so
 * a failure part way loses nothing, and its build's id is derived from the draft, so a second tab
 * moving it at the same time makes the same build and not another. A draft that can't be read
 * stays where it is.
 */
export function moveDrafts(): void {
  try {
    const storage = window.localStorage;
    storage.removeItem(MODE_KEY);
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
      (key): key is string => key === DRAFT_KEY || (key?.startsWith(SHARED_PREFIX) ?? false),
    );
    for (const key of keys) {
      const draft = draftSchema.safeParse(readJson(storage.getItem(key)));
      if (!draft.success) continue;
      const { writtenAt, build, bought } = draft.data;
      const from = key === DRAFT_KEY ? "draft" : key.slice(SHARED_PREFIX.length);
      const id = `${from}-${writtenAt}`;
      // Already moved, by a tab that closed before removing the draft: what is there may since
      // have been edited, so it stands.
      const moved =
        isStored(id) ||
        storeBuild(id, { updatedAt: writtenAt, build, locked: [], aside: [], bought });
      if (moved) storage.removeItem(key);
    }
  } catch {
    // Storage that can't be read holds no drafts.
  }
}

function readJson(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? "");
  } catch {
    return null;
  }
}
