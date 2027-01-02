import { expect, it } from "vitest";
import { fixtureClient } from "../__fixtures__/client.js";
import { readExits } from "./exits.js";
import type { Projector } from "./project.js";
import type { MapsDocument, RawMap } from "./read.js";

/** The Lab has no drawing. This one has every position where it is. */
const project: Projector = {
  drawing: null,
  spot: ({ x, z }) => ({ u: x, v: z, floor: 0 }),
  exitSpot: () => ({ u: 0, v: 0, floor: 0 }),
};

it("gives every switch in order of use, also where upstream doesn't say what they do", async () => {
  const client = fixtureClient();
  const { maps } = await client.fetchResource<MapsDocument>("maps");
  const texts = await client.fetchTexts("maps");
  const raw = (Object.values(maps) as RawMap[]).find((map) => map.normalizedName === "the-lab")!;
  const fail = (text: string) => expect.unreachable(text);
  const exits = readExits({
    ...{ slug: "the-lab", mode: "pvp", raw, texts, project, fail, warn: fail },
    pvp: { raw, texts },
    itemName: () => "",
    noted: () => undefined,
  });
  const switchesOf = (name: string) =>
    exits.find((exit) => exit.name === name)!.switches.map(({ u, v }) => [u, v]);
  // The power, the button that calls the elevator, and the one that sends it up.
  expect(switchesOf("Medical Block Elevator")).toEqual([
    [-124.76, -313.81],
    [-114.11, -343.2],
    [-112.8, -342.76],
  ]);
  expect(switchesOf("Sewage Conduit")).toEqual([[-136.76, -254.51]]);
});
