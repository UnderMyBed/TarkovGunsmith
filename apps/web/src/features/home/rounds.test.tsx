// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import type { AmmoData } from "@tarkov/data";
import { C12, C556, profileAt } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { renderPage } from "../../test/render-page.js";
import { armorPreset, targetOf } from "../ammo/armor.js";
import { evaluateRounds } from "../ammo/evaluate.js";
import { bestBuy } from "../ammo/recommend.js";
import { hitsOf } from "../ammo/sort.js";
import { bestRounds, commonRounds } from "./rounds-best.js";
import { HomeRounds } from "./rounds.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});
afterEach(cleanup);

const LL2 = profileAt(2);
const links = () =>
  within(screen.getByRole("list"))
    .getAllByRole("link")
    .map((a) => [a.textContent, a.getAttribute("href")]);

describe("bestRounds", () => {
  it("gives the Ammo page's best buy for each caliber, fewest hits first", () => {
    const rows = evaluateRounds(data.rounds, targetOf(armorPreset(4, data), data, 1), LL2);
    const expected = new Map(
      [...new Set(data.rounds.map((r) => r.caliber))].flatMap((caliber) => {
        const best = bestBuy(rows.filter((r) => r.round.caliber === caliber));
        return best === null ? [] : [[caliber, best.round.id] as const];
      }),
    );
    const best = bestRounds(data, LL2);
    expect(best.length).toBeGreaterThan(1);
    expect(new Map(best.map((r) => [r.round.caliber, r.round.id]))).toEqual(expected);
    const hits = best.map(hitsOf);
    expect(hits).toEqual([...hits].sort((a, b) => a - b));
  });

  it("can keep to the calibers the most guns fire", () => {
    const [gun] = data.guns;
    const own = bestRounds(data, LL2).at(-1)!.round.caliber;
    const guns = [0, 1].map((i) => ({ ...gun!, id: `gun-${i}`, caliber: own }));
    expect(commonRounds({ ...data, guns }, LL2, 1).map((r) => r.round.caliber)).toEqual([own]);
    expect(commonRounds(data, LL2, 99)).toEqual(bestRounds(data, LL2));
  });

  it("keeps to the calibers asked for", () => {
    expect(bestRounds(data, LL2, new Set([C556])).map((r) => r.round.shortName)).toEqual(["FMJ"]);
    expect(bestRounds(data, LL2, new Set(["gone"]))).toEqual([]);
  });

  it("leaves out a round that doesn't kill within the hits counted", () => {
    const weak = data.rounds
      .filter((r) => r.caliber === C556)
      .map((r) => ({ ...r, damage: 1, penetration: 1 }));
    expect(bestRounds({ ...data, rounds: weak }, LL2)).toEqual([]);
  });

  it("names none when the data has no class 4 armor to check against", () => {
    expect(bestRounds({ ...data, vests: [], plates: [] }, LL2)).toEqual([]);
  });
});

describe("HomeRounds", () => {
  it("links each caliber to its rounds, and counts shells for a shotgun", async () => {
    await renderPage(<HomeRounds data={data} gate={LL2} />);
    expect(screen.getByRole("region", { name: "Best rounds you can buy now" })).toBeVisible();
    expect(links()).toContainEqual(["5.56x45 FMJ 10 hits to kill ₽169", `/ammo?caliber=${C556}`]);
    const shells = links().find(([, href]) => href?.endsWith(C12));
    expect(shells?.[0]).toMatch(/^12 gauge .* shells? to kill/);
    expect(screen.getByRole("link", { name: "All rounds" })).toHaveAttribute("href", "/ammo");
  });

  it("says what traders sell to a player with no level set", async () => {
    await renderPage(<HomeRounds data={data} gate={null} />);
    expect(screen.getByRole("region", { name: "Best rounds traders sell" })).toBeVisible();
  });

  it("says when there is nothing to buy", async () => {
    await renderPage(<HomeRounds data={{ ...data, rounds: [] }} gate={LL2} />);
    expect(screen.getByText("No trader sells you a round yet.")).toBeVisible();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
