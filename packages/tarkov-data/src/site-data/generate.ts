import type { AmmoData } from "../ammo-data/types.js";
import type { HideoutData } from "../hideout-data/types.js";
import { compareText } from "../item-availability.js";
import type { MapData } from "../map-data/types.js";
import type { QuestData } from "../quest-data/types.js";
import type { BuilderSnapshot } from "../snapshot/types.js";
import { SITE_DATA_SCHEMA, type SiteData } from "./types.js";

/** The files of one build, which `site.json` is counted from so that it can't disagree with them. */
export interface SiteFiles {
  readonly snapshot: BuilderSnapshot;
  readonly ammo: AmmoData;
  readonly quests: QuestData;
  readonly hideout: HideoutData;
  readonly maps: MapData;
}

/** `shortName` gives what the site calls a map where there is little room. */
export function buildSiteData(
  { snapshot, ammo, quests, hideout, maps }: SiteFiles,
  shortName: (slug: string, name: string) => string,
): SiteData {
  return {
    schema: SITE_DATA_SCHEMA,
    source: snapshot.source,
    dataAsOf: snapshot.dataAsOf,
    counts: {
      guns: snapshot.weapons.length,
      rounds: ammo.rounds.length,
      quests: quests.quests.length,
      stations: hideout.stations.length,
      maps: maps.maps.length,
    },
    maps: maps.maps
      .map(({ slug, name }) => ({ slug, name, shortName: shortName(slug, name) }))
      .sort((a, b) => compareText(a.name, b.name)),
  };
}
