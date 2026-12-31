import type { WeaponPreset } from "@tarkov/data";
import type { Area } from "./areas.js";

/** Presets upstream gave a made-up id ("preset" in hex): their pictures cannot be trusted. */
const MADE_UP_ID = /^707265736574/;

export interface BuildPicture {
  /** The item whose picture shows: a preset, or the bare gun. */
  readonly itemId: string;
  /** The preset's name without the gun's, or `null` for the bare gun. */
  readonly name: string | null;
  /** How many of the build's parts it shows. */
  readonly shown: number;
  /** Whether it shows this build exactly. */
  readonly exact: boolean;
}

/** "M4A1 2k17 NY" on an M4A1 → "2k17 NY"; a preset named only for its gun is the "default". */
export function presetName(preset: Pick<WeaponPreset, "shortName">, weaponShortName: string) {
  const name = preset.shortName.startsWith(weaponShortName)
    ? preset.shortName.slice(weaponShortName.length).trim()
    : preset.shortName;
  return name === "" ? "default" : name;
}

/**
 * The picture that comes closest to a build: the preset with the most of its parts in the same
 * slots, the default on a tie. The bare gun when the build is empty, or when every preset has a
 * made-up id. `presets` lists the default first.
 */
export function closestPicture(
  weapon: { readonly id: string; readonly shortName: string },
  presets: readonly WeaponPreset[],
  attachments: Readonly<Record<string, string>>,
): BuildPicture {
  const paths = Object.keys(attachments);
  const bare = { itemId: weapon.id, name: null, shown: 0, exact: paths.length === 0 };
  if (paths.length === 0) return bare;
  let best: BuildPicture | null = null;
  for (const preset of presets) {
    if (MADE_UP_ID.test(preset.id)) continue;
    const shown = paths.filter((path) => preset.attachments[path] === attachments[path]).length;
    if (best !== null && shown <= best.shown) continue;
    best = {
      itemId: preset.id,
      name: presetName(preset, weapon.shortName),
      shown,
      exact: shown === paths.length && shown === Object.keys(preset.attachments).length,
    };
  }
  return best ?? bare;
}

/** The line under the picture that says what it shows. */
export function pictureCaption(
  picture: BuildPicture,
  parts: number,
  whose: "your" | "its" = "your",
): string {
  if (picture.name === null) {
    return picture.exact
      ? "Picture: the bare gun."
      : `Picture: the bare gun, without ${whose} parts.`;
  }
  if (picture.exact) return `Picture: ${picture.name} preset.`;
  return `Picture: ${picture.name} preset, the closest match. It shows ${picture.shown} of ${whose} ${parts} ${parts === 1 ? "part" : "parts"}.`;
}

/** Where an area sits on a picture, in percent of its width and height. */
export type PicturePoints = Partial<Record<Area, readonly [x: number, y: number]>>;

/** Pictures whose areas were placed by hand, by item id. Any other shows its labels without lines. */
export const PICTURE_POINTS: Readonly<Record<string, PicturePoints>> = {
  // M4A1 2k17 NY
  "5a32808386f774764a3226d9": {
    Barrel: [8, 27],
    Lights: [22, 28],
    Handguard: [38, 27],
    Sights: [56, 8],
    Body: [69, 40],
    Stock: [88, 36],
  },
  // M4A1 Carbine
  "5af08cf886f774223c269184": {
    Barrel: [15, 29],
    Handguard: [38, 28],
    Sights: [60, 14],
    Body: [66, 38],
    Stock: [86, 30],
  },
  // AK-74N
  "5841474424597759ba49be91": {
    Barrel: [14, 30],
    Handguard: [38, 30],
    Sights: [47, 18],
    Body: [62, 30],
    Stock: [84, 38],
  },
  // AK-74M
  "5acf7db286f7743a9c7092e3": {
    Barrel: [14, 30],
    Handguard: [38, 30],
    Sights: [47, 18],
    Body: [62, 30],
    Stock: [84, 35],
  },
  // AK-103
  "5acf7e2b86f7740874790e20": {
    Barrel: [14, 30],
    Handguard: [38, 30],
    Sights: [47, 18],
    Body: [62, 30],
    Stock: [84, 35],
  },
  // AKM
  "59e8d2ab86f77407f03fc9c2": {
    Barrel: [15, 30],
    Handguard: [37, 30],
    Sights: [46, 17],
    Body: [60, 30],
    Stock: [84, 38],
  },
  // HK 416A5
  "5c0d1e9386f77440120288b7": {
    Barrel: [14, 31],
    Handguard: [36, 30],
    Sights: [62, 14],
    Body: [66, 38],
    Stock: [84, 36],
  },
  // MPX
  "58dffca786f774083a256ab1": {
    Barrel: [17, 29],
    Handguard: [32, 26],
    Sights: [54, 12],
    Body: [54, 30],
    Stock: [78, 27],
  },
  // RSASS
  "5a3a85af86f774745637d46c": {
    Barrel: [18, 33],
    Handguard: [40, 31],
    Body: [62, 36],
    Stock: [84, 38],
  },
  // SVDS
  "5c98be1e86f7741cc96ffd79": {
    Barrel: [14, 39],
    Handguard: [38, 37],
    Sights: [47, 31],
    Body: [62, 38],
    Stock: [84, 40],
  },
};
