import type {
  GameMap,
  MapBoss,
  MapData,
  MapDrawing,
  MapExit,
  MapMode,
  MapSpot,
  Quest,
  QuestProgress,
} from "@tarkov/data";
import { at, progressOf } from "../quests/testing.js";
import { questView, type QuestView } from "../quests/view.js";

/** 1,000 m across and half as high, with an upper floor and a cellar that isn't drawn. */
export const DRAWING: MapDrawing = {
  width: 1000,
  height: 500,
  metres: 1000,
  floors: [
    { name: "Ground", image: "a-0.webp" },
    { name: "2nd Floor", image: "a-1.webp" },
    { name: "Cellar", image: null },
  ],
};

export const spot = (u: number, v: number, floor = 0): MapSpot => ({ u, v, floor });

export const makeExit = (name: string, over: Partial<MapExit> = {}): MapExit => ({
  id: name,
  name,
  ...spot(0.5, 0.5),
  side: "pmc",
  cost: null,
  flare: false,
  coop: false,
  switches: [],
  note: null,
  ...over,
});

export const makeBoss = (name: string, over: Partial<MapBoss> = {}): MapBoss => ({
  name,
  chance: 50,
  called: null,
  later: false,
  places: [],
  ...over,
});

/** A map that has nothing in any mode, but for what `mode` says of PvP. */
export const makeMap = (
  slug: string,
  over: Partial<GameMap> = {},
  mode: Partial<MapMode> = {},
): GameMap => {
  const none: MapMode = { access: [], exits: [], bosses: [], nightBosses: null, locks: [] };
  return {
    slug,
    name: slug.toUpperCase(),
    minutes: 40,
    players: "9-12",
    drawing: DRAWING,
    transits: [],
    stashes: [],
    modes: { pvp: { ...none, ...mode }, pve: none, season: none },
    ...over,
  };
};

/** Where steps are done on Customs, by their ids. */
export const placesOf = (spots: Record<string, readonly MapSpot[]>): Pick<MapData, "places"> => ({
  places: Object.fromEntries(
    Object.entries(spots).map(([id, all]) => [id, all.map((one) => ({ ...one, map: "customs" }))]),
  ),
});

/** What the player sees with these quests added. */
export const viewOf = (quests: readonly Quest[], over: Partial<QuestProgress> = {}): QuestView =>
  questView(at(quests, progressOf({ active: quests.map(({ slug }) => slug), ...over })));
