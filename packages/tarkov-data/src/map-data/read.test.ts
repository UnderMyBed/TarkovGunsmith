import { describe, expect, it } from "vitest";
import { fixtureClient, MAP_FIXTURES } from "../__fixtures__/client.js";
import { TarkovApiError, type TranslatingClient } from "../client.js";
import { fetchMapDocuments } from "./read.js";
import type { GameMode } from "./types.js";

/** Every mode's captured maps, but for one mode, whose request for `resource` fails. */
const without = (gone: GameMode, status: number, resource = "maps") =>
  fetchMapDocuments((mode): TranslatingClient => {
    const client = fixtureClient({ maps: MAP_FIXTURES[mode] });
    const fail = () => Promise.reject(new TarkovApiError("no", resource, status));
    return mode === gone ? { ...client, fetchResource: fail } : client;
  });

describe("fetchMapDocuments", () => {
  it("goes on without the season's maps when upstream has none", async () => {
    const { pvp, pve, season } = await without("season", 404);
    expect(season).toBeNull();
    expect(Object.keys(pvp.document.maps)).toEqual(Object.keys(pve.document.maps));
  });

  it.each([
    ["season", 500, "maps"],
    ["season", 0, "maps"],
    ["season", 404, "maps_en"],
    ["pve", 404, "maps"],
    ["pvp", 404, "maps"],
  ] as const)("fails when %s answers %i for %s", async (mode, status, resource) => {
    await expect(without(mode, status, resource)).rejects.toBeInstanceOf(TarkovApiError);
  });
});
