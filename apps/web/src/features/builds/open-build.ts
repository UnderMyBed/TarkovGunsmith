import { loadSavedBuild, type AsidePart, type BuilderSnapshot } from "@tarkov/data";
import type { OpenedBuild } from "../builder/useBuilderState.js";
import type { SavedBuild } from "./saved-builds.js";

/**
 * A stored build read against today's game data. Parts of the build that no longer have a place
 * are kept as `orphaned`; a lock with nothing under it, and anything set aside that has left the
 * game, are dropped.
 */
export function openBuild(saved: Omit<SavedBuild, "id">, snapshot: BuilderSnapshot): OpenedBuild {
  const build = loadSavedBuild(saved.build, snapshot);
  const known = new Set(snapshot.parts.map((p) => p.id));
  const aside = saved.aside
    .filter((part) => known.has(part.itemId))
    .map((part): AsidePart => {
      const under = Object.entries(part.under).filter(([, itemId]) => known.has(itemId));
      return { ...part, under: Object.fromEntries(under) };
    });
  return {
    build,
    locked: saved.locked.filter((path) => build.attachments[path] !== undefined),
    aside,
    bought: saved.bought,
  };
}
