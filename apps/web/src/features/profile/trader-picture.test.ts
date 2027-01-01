import { expect, it } from "vitest";
import { capturedBuilderData, capturedQuestData } from "../../test/captured-data.js";
import { TRADER_IDS } from "./trader-picture.js";

it("has the picture of every trader with quests or offers", async () => {
  const { snapshot } = await capturedBuilderData();
  const known = new Map(snapshot.traders.map((trader) => [trader.normalizedName, trader.id]));
  for (const slug of Object.keys((await capturedQuestData()).traders)) {
    expect([slug, TRADER_IDS[slug]]).toEqual([slug, known.get(slug)]);
  }
});
