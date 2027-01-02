import { beforeAll, describe, expect, it } from "vitest";
import type { GameMap, MapData } from "@tarkov/data";
import { capturedMapData } from "../../test/captured-data.js";
import { makeBoss, makeMap } from "../maps/testing.js";
import { raidBosses } from "./raid-bosses.js";

let maps: MapData;
beforeAll(async () => {
  maps = await capturedMapData();
});
const mapOf = (slug: string): GameMap => maps.maps.find((map) => map.slug === slug)!;
const shorts = (map: GameMap) => raidBosses(map, "pvp").map(({ short }) => short);

describe("raidBosses", () => {
  it("lists a map's, likeliest first, without Santa Claus", () => {
    expect(shorts(mapOf("customs"))).toEqual([
      "Reshala 60%",
      "Partisan 25%",
      "Knight and the Goons 20%",
      "Cultist Priest 20%",
    ]);
    expect(raidBosses(mapOf("customs"), "pvp")[0]).toMatchObject({
      name: "Reshala",
      chance: "60%",
      text: "Dorms, New Gas Station or Stronghold",
    });
  });

  it("says what is different at night", () => {
    expect(shorts(mapOf("factory"))).toEqual([
      "Tagilla 35% (60% at night)",
      "Cultist Priest 8% at night",
    ]);
    expect(raidBosses(mapOf("factory"), "pvp").map(({ text }) => text)).toEqual([
      "Anywhere. 60% at night",
      "Anywhere. At night only",
    ]);
  });

  it("says who is there by day only", () => {
    const map = makeMap("a", {}, { bosses: [makeBoss("Tagilla")], nightBosses: [] });
    expect(shorts(map)).toEqual(["Tagilla 50% by day"]);
  });

  it("is of the mode asked for", () => {
    expect(raidBosses(mapOf("interchange"), "pve").map(({ short }) => short)).toContain(
      "Killa 75%",
    );
  });

  it("says who has to be called, and who can come later", () => {
    const levers = makeBoss("Raiders", { chance: 0, called: [20, 30] });
    expect(shorts(makeMap("a", {}, { bosses: [levers] }))).toEqual(["Raiders 20–30% if called"]);
    expect(shorts(mapOf("terminal"))[2]).toBe("Killa (can turn up during the raid)");
  });
});
