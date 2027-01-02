import { expect, it } from "vitest";
import type { HideoutLevel } from "@tarkov/data";
import { capturedHideoutData } from "../../test/captured-data.js";
import { DATA } from "./testing.js";

/** What the rules go by: what a level needs, whatever order the file lists it in. */
const needs = ({ seconds, items, cash, stations, traders, skills }: HideoutLevel) => ({
  seconds,
  items: items.map((one) => `${one.count} ${one.item} ${one.foundInRaid}`).sort(),
  cash: cash.map(({ item, count }) => `${count} ${item}`).sort(),
  stations: stations.map(({ station, level }) => `${station} ${level}`).sort(),
  traders: traders.map(({ trader, level }) => `${trader} ${level}`).sort(),
  skills: skills.map(({ name, level }) => `${name} ${level}`).sort(),
});

it("the tests' stations are the captures'", async () => {
  const captured = await capturedHideoutData();
  const levels = (data: typeof captured) =>
    Object.fromEntries(data.stations.map((one) => [one.slug, one.levels.map(needs)]));
  expect(levels(DATA)).toEqual(levels(captured));
});
