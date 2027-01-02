import { mergeTranslations } from "../translations.js";
import type { TranslatingClient } from "../client.js";
import type { GameMode } from "../map-data/types.js";
import itemsFixture from "./items-sample.json" with { type: "json" };
import tasksFixture from "./tasks-sample.json" with { type: "json" };
import tradersFixture from "./traders-sample.json" with { type: "json" };
import bartersFixture from "./barters-sample.json" with { type: "json" };
import craftsFixture from "./crafts-sample.json" with { type: "json" };
import mapsFixture from "./maps-sample.json" with { type: "json" };
import pveMapsFixture from "./maps-pve-sample.json" with { type: "json" };
import seasonMapsFixture from "./maps-season-sample.json" with { type: "json" };
import hideoutFixture from "./hideout-sample.json" with { type: "json" };

export interface Capture {
  document: unknown;
  lang: Record<string, string>;
}

const FIXTURES: Record<string, Capture> = {
  items: itemsFixture,
  tasks: tasksFixture,
  traders: tradersFixture,
  barters: bartersFixture,
  crafts: craftsFixture,
  hideout: hideoutFixture,
  maps: mapsFixture,
};

/** The maps captured of each mode. */
export const MAP_FIXTURES: Readonly<Record<GameMode, Capture>> = {
  pvp: mapsFixture,
  pve: pveMapsFixture,
  season: seasonMapsFixture,
};

/**
 * A client backed by the committed fixtures, translations merged exactly as the real client
 * merges them.
 *
 * `structuredClone` per call because `mergeTranslations` rewrites the document in place — a
 * shared fixture object would be mutated by the first test and read pre-translated by the rest,
 * hiding merge bugs.
 *
 * `overrides` swaps in another capture for a resource (the preset oracle's items document, say)
 * while the rest keep coming from the shared samples.
 */
export function fixtureClient(
  overrides: Readonly<Record<string, Capture>> = {},
): TranslatingClient {
  return {
    fetchTexts: (resource) =>
      Promise.resolve(
        new Set(Object.values((overrides[resource] ?? FIXTURES[resource])?.lang ?? {})),
      ),
    fetchResource: <T>(resource: string): Promise<T> => {
      const fixture = overrides[resource] ?? FIXTURES[resource];
      if (fixture === undefined) {
        return Promise.reject(new Error(`no fixture for resource "${resource}"`));
      }
      return Promise.resolve(
        mergeTranslations(structuredClone(fixture.document) as never, fixture.lang),
      );
    },
  };
}
