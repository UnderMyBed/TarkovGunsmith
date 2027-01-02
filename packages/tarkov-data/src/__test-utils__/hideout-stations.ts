import type { HideoutStation } from "../hideout-data/types.js";

/** A station whose levels need these levels of other stations, level 1 first, and nothing else. */
export const station = (
  id: string,
  slug: string,
  name: string,
  needs: readonly Readonly<Record<string, number>>[],
): HideoutStation => ({
  id,
  slug,
  name,
  picture: "",
  levels: needs.map((need, i) => ({
    id: `${id}-${i + 1}`,
    seconds: 0,
    items: [],
    cash: [],
    stations: Object.entries(need).map(([other, level]) => ({ station: other, level })),
    traders: [],
    skills: [],
    gives: [],
  })),
});

/** Every station, with the other stations each level needs, as upstream had them on 2026-12-30. */
export const STATIONS: readonly HideoutStation[] = [
  station("5d3b396e33c48f02b81cd9f3", "generator", "Generator", [
    { security: 1 },
    { security: 1, vents: 1 },
    { security: 3, vents: 3 },
  ]),
  station("5d484fda654e7600681d9315", "workbench", "Workbench", [
    {},
    { illumination: 1 },
    { generator: 2, stash: 2 },
  ]),
  station("5d484fcd654e7668ec2ec322", "medstation", "Medstation", [
    {},
    { generator: 1 },
    { generator: 2, lavatory: 2 },
  ]),
  station("5d484fd1654e76006732bf2e", "nutrition-unit", "Nutrition Unit", [
    { generator: 1 },
    { lavatory: 2 },
    { generator: 2, lavatory: 2, stash: 2 },
  ]),
  station("5d484fba654e7600691aadf7", "lavatory", "Lavatory", [
    {},
    { "water-collector": 1, vents: 1 },
    { vents: 2, "water-collector": 2 },
  ]),
  station("5d484fc8654e760065037abf", "water-collector", "Water Collector", [
    {},
    { workbench: 1 },
    { generator: 3, heating: 2 },
  ]),
  station("5d473c1e081959000e530190", "vents", "Vents", [{}, {}, { generator: 1 }]),
  station("5d484fb3654e7600681d9314", "security", "Security", [
    {},
    { illumination: 1 },
    { illumination: 3 },
  ]),
  station("5d388e97081959000a123acf", "heating", "Heating", [
    {},
    { vents: 1 },
    { generator: 2, workbench: 2 },
  ]),
  station("5d494a205b56502f18c98a06", "illumination", "Illumination", [
    {},
    { generator: 1 },
    { generator: 2, workbench: 1 },
  ]),
  station("5d484fd6654e76051d3cc791", "rest-space", "Rest Space", [
    { vents: 1 },
    { generator: 1 },
    {},
  ]),
  station("5d484fc0654e76006657e0ab", "stash", "Stash", [
    {},
    { vents: 1 },
    { vents: 2, heating: 2 },
    { generator: 3, workbench: 3, heating: 3, "intelligence-center": 2 },
  ]),
  station("5d484fdf654e7600691aadf8", "intelligence-center", "Intelligence Center", [
    { security: 1, vents: 1, generator: 1, workbench: 1 },
    { security: 2, medstation: 2, "nutrition-unit": 2 },
    { workbench: 3, generator: 3 },
  ]),
  station("5d484fe3654e76006657e0ac", "shooting-range", "Shooting Range", [
    { illumination: 1 },
    { illumination: 3, workbench: 2 },
    {},
  ]),
  station("637b39f02e873739ec490215", "defective-wall", "Defective Wall", [
    { medstation: 1, "water-collector": 1 },
    {},
    {},
    {},
    {},
    {},
  ]),
  station("6377a9b9a93bde8fa30eb79a", "gym", "Gym", [
    { "defective-wall": 6, illumination: 2, vents: 2 },
  ]),
  station("5d494a0e5b56502f18c98a02", "library", "Library", [{ "rest-space": 3 }]),
  station("5d494a175b56502f18c98a04", "scav-case", "Scav Case", [{ "intelligence-center": 2 }]),
  station("5d494a445b56502f18c98a10", "bitcoin-farm", "Bitcoin Farm", [
    { "intelligence-center": 2 },
    { generator: 3 },
    { "solar-power": 1, "water-collector": 3 },
  ]),
  station("5d494a315b56502f18c98a0a", "air-filtering-unit", "Air Filtering Unit", [
    { generator: 3, vents: 3 },
  ]),
  station("5d494a3f5b56502f18c98a0e", "booze-generator", "Booze Generator", [
    { "water-collector": 3, "nutrition-unit": 3 },
  ]),
  station("5d494a385b56502f18c98a0c", "solar-power", "Solar Power", [
    { generator: 3, workbench: 3 },
  ]),
  station("5d494a295b56502f18c98a08", "hall-of-fame", "Hall of Fame", [
    { "defective-wall": 6, illumination: 2 },
    {},
    {},
  ]),
  station("63db64cbf9963741dc0d741f", "weapon-rack", "Weapon Rack", [
    { illumination: 3, stash: 2 },
    { "shooting-range": 2, workbench: 2, stash: 3 },
    { "shooting-range": 3, workbench: 3 },
  ]),
  station("65e5bb1713227bb7690cea0a", "gear-rack", "Gear Rack", [
    { "defective-wall": 6, illumination: 2 },
    { "hall-of-fame": 1 },
    { "hall-of-fame": 2 },
  ]),
  station("667298e75ea6b4493c08f266", "cultist-circle", "Cultist Circle", [{ security: 1 }]),
  station("5df8a81f8f77747fcf5f5702", "christmas-tree", "Christmas Tree", [{ generator: 1 }]),
];
