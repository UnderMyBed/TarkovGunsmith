import type { GameMap, GameMode } from "@tarkov/data";
import { bossRows, type BossRow } from "../maps/bosses.js";
import { lowerFirst } from "../text/words.js";

/** A boss to expect on a raid. */
export interface RaidBoss {
  readonly name: string;
  /** "60%", or "" when it isn't known. */
  readonly chance: string;
  readonly text: string;
  /** All of it that fits a list in one sentence: "Tagilla 35% (60% at night)". */
  readonly short: string;
}

/** He brings presents, so he is nothing to plan for. */
const NO_THREAT = "Santa Claus";

const CALLED = "if called";
const LATER = "Can turn up during the raid";

function shortText({ name, chance, chanceText, text }: BossRow): string {
  if (chanceText !== "") return `${name} ${chanceText}${chance > 0 ? "" : ` ${CALLED}`}`;
  return text.endsWith(LATER) ? `${name} (${lowerFirst(LATER)})` : name;
}

function raidBoss(row: BossRow, when = "", shortWhen = ""): RaidBoss {
  return {
    name: row.name,
    chance: row.chanceText,
    text: when === "" ? row.text : `${row.text}. ${when}`,
    short: shortText(row) + shortWhen,
  };
}

/** The bosses of a map by day, with what differs at night, then the ones only night has. */
export function raidBosses(map: GameMap, mode: GameMode): readonly RaidBoss[] {
  const rows = (isNight: boolean) =>
    bossRows(map, mode, isNight).filter(({ name }) => name !== NO_THREAT);
  const day = rows(false);
  if (map.modes[mode].nightBosses === null) return day.map((row) => raidBoss(row));
  const night = rows(true);
  return [
    ...day.map((row) => {
      const after = night.find(({ name }) => name === row.name);
      if (after === undefined) return raidBoss(row, "By day only", " by day");
      if (after.chanceText === row.chanceText || after.chanceText === "") return raidBoss(row);
      const change = `${after.chanceText} at night`;
      return raidBoss(row, change, ` (${change})`);
    }),
    ...night
      .filter(({ name }) => !day.some((row) => row.name === name))
      .map((row) => raidBoss(row, "At night only", " at night")),
  ];
}
