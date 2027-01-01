import type { WeaponPreset } from "@tarkov/data";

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

/** What the picture shows, in words. */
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
