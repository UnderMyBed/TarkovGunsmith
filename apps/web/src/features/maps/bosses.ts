import type { GameMap, GameMode, MapBoss } from "@tarkov/data";
import { listed, plural, upperFirst } from "../text/words.js";

/** A boss as the page lists it. */
export interface BossRow {
  readonly name: string;
  /** What a label calls it. */
  readonly shortName: string;
  readonly chance: number;
  /** "60%", the range when it has to be called, or "" when it isn't known. */
  readonly chanceText: string;
  /** Where it is, and what brings it, without the last full stop. */
  readonly text: string;
  readonly places: MapBoss["places"];
}

const SHORT_NAMES: Readonly<Record<string, string>> = {
  "Knight and the Goons": "Knight",
  "Cultist Priest": "Cultists",
  "Russian Armed Forces": "Soldiers",
  "UNTAR reinforcements": "UNTAR",
  "UNTAR soldiers": "UNTAR",
};

/** He brings presents, so he is the least to plan for. */
const LAST = "Santa Claus";

function whereText({ name, places }: MapBoss, mode: GameMode): string {
  if (name === "Partisan" && mode === "pvp") return "Hunts low-karma players, anywhere";
  if (places.length === 0) return "Anywhere";
  const names = [
    ...new Set(places.flatMap((place) => place.name ?? []).filter((place) => place !== name)),
  ];
  if (names.length > 0) return upperFirst(listed(names.slice(0, 4), Infinity, "or"));
  return places.length === 1 ? "One place" : plural(places.length, "place");
}

function bossRow(boss: MapBoss, mode: GameMode): BossRow {
  const { name, chance, called, later, places } = boss;
  const range =
    called === null ? "" : called[0] === called[1] ? `${called[0]}%` : `${called[0]}–${called[1]}%`;
  let when = "";
  if (later && chance === 0) when = "Can turn up during the raid";
  else if (called !== null) {
    when =
      chance > 0
        ? `Each lever or switch someone pulls can bring more, ${range} chance`
        : "Only if someone pulls a lever or switch";
  }
  return {
    name,
    shortName: SHORT_NAMES[name] ?? name,
    chance,
    chanceText: chance > 0 ? `${chance}%` : range,
    text: [whereText(boss, mode), ...(when === "" ? [] : [when])].join(". "),
    places,
  };
}

/** The bosses of a map, likeliest first. `isNight` only matters where night has its own. */
export function bossRows({ modes }: GameMap, mode: GameMode, isNight: boolean): BossRow[] {
  const { bosses, nightBosses } = modes[mode];
  return (isNight && nightBosses !== null ? nightBosses : bosses)
    .map((boss) => bossRow(boss, mode))
    .sort((a, b) => Number(a.name === LAST) - Number(b.name === LAST) || b.chance - a.chance);
}

/** What the card says about a boss. */
export function bossCardText({ chance, chanceText, text }: BossRow): string {
  const often =
    chanceText === "" ? "" : `${chanceText} ${chance > 0 ? "to be in your raid" : "if called"}. `;
  return `${often}${text}.`;
}

/** The places with a mark. A group spread over many unnamed ones would hide the map. */
export const markedPlaces = ({ places }: BossRow): MapBoss["places"] =>
  places.filter((place, i) => place.name !== null || i < 4);
