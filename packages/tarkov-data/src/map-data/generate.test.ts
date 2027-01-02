import { describe, expect, it, vi } from "vitest";
import { fixtureClient, MAP_FIXTURES } from "../__fixtures__/client.js";
import { fetchQuestDocuments } from "../quest-data/generate.js";
import { SnapshotDriftError } from "../snapshot/records.js";
import { EXIT_NOTES } from "./exit-notes.js";
import { UNNAMED_EXIT } from "./exits.js";
import { mapCounts } from "./counts.js";
import { buildMapData } from "./generate.js";
import { MAP_FLOORS } from "./limits.js";
import { fetchMapDocuments, type RawMap } from "./read.js";
import { GAME_MODES, type GameMode, type MapData } from "./types.js";

/** The captured documents, and a way into one map of a mode for tests that change it. */
async function captured() {
  const docs = await fetchQuestDocuments(fixtureClient());
  const fetched = await fetchMapDocuments((mode) => fixtureClient({ maps: MAP_FIXTURES[mode] }));
  const modes = { ...fetched, season: fetched.season! };
  return {
    docs,
    modes,
    raw: (slug: string, mode: GameMode = "pvp") =>
      (Object.values(modes[mode].document.maps) as RawMap[]).find(
        (map) => map.normalizedName === slug,
      ) as { -readonly [K in keyof RawMap]: RawMap[K] },
  };
}
type Captured = Awaited<ReturnType<typeof captured>>;

/** The map data after one change to the captured documents. */
async function build(
  change: (raw: Captured) => void = () => undefined,
  warn?: (text: string) => void,
) {
  const raw = await captured();
  change(raw);
  return buildMapData(raw.docs, raw.modes, "fixtures", warn);
}
async function problemsAfter(change: (raw: Captured) => void): Promise<readonly string[]> {
  try {
    await build(change);
  } catch (error) {
    if (error instanceof SnapshotDriftError) return error.problems;
    throw error;
  }
  throw new Error("expected a SnapshotDriftError");
}
/** The map data after one change, and what it warns of beyond what the captures always do. */
async function buildWarned(change: (raw: Captured) => void) {
  const warnings: string[] = [];
  const data = await build(change, (text) => warnings.push(text));
  return { data, warnings: warnings.filter((text) => !text.startsWith("terminal: access item")) };
}
const mapIn = (data: MapData, slug: string) => data.maps.find((map) => map.slug === slug)!;
const exitsOf = (data: MapData, slug: string, mode: GameMode = "pvp") =>
  mapIn(data, slug).modes[mode].exits;
const exitIn = (data: MapData, slug: string, name: string, mode: GameMode = "pvp") =>
  exitsOf(data, slug, mode).find((exit) => exit.name === name)!;

describe("buildMapData over the captured documents", () => {
  it("holds every map in alphabetical order, each version of one once", async () => {
    const data = await build();
    expect(data).toMatchObject({
      ...{ schema: 1, source: "fixtures" },
      gameModes: ["pvp", "pve", "season"],
    });
    expect(data.maps.map((map) => map.name)).toEqual([
      ...["Customs", "End of the Line", "Factory", "Ground Zero", "Icebreaker", "Interchange"],
      ...["Lighthouse", "Reserve", "Shoreline", "Streets of Tarkov", "Terminal", "The Lab"],
      ...["The Labyrinth", "Woods"],
    ]);
    expect(mapIn(data, "customs")).toMatchObject({ minutes: 35, players: "10-12" });
    // Level 21 and up's version.
    expect(mapIn(data, "ground-zero").players).toBe("9-12");
    const without = data.maps.filter((map) => map.drawing === null).map((map) => map.slug);
    expect(without).toEqual(["end-of-the-line", "icebreaker", "the-lab", "the-labyrinth"]);
  });

  it("gives Factory its bosses at night, and no other map any", async () => {
    const data = await build();
    for (const mode of GAME_MODES) {
      const night = data.maps.filter((map) => map.modes[mode].nightBosses !== null);
      expect(night.map((map) => map.slug)).toEqual(["factory"]);
      expect(night[0]!.modes[mode].nightBosses!.map((boss) => boss.name)).toContain(
        "Cultist Priest",
      );
    }
  });

  it("reads a way out's place, price and marks", async () => {
    const data = await build();
    expect(exitIn(data, "customs", "Dorms V-Ex")).toMatchObject({
      ...{ side: "pmc", u: 0.4831, v: 0.9606, floor: 0 },
      cost: { item: "Roubles" },
    });
    const flare = exitIn(data, "customs", "Railroad Passage");
    expect(flare).toMatchObject({ flare: true, coop: false });
    const coop = exitIn(data, "customs", "Boiler Room Basement");
    expect(coop).toMatchObject({ side: "shared", flare: false, coop: true, floor: 4 });
  });

  it("gives every way out an id of its own, also two that share upstream's", async () => {
    const data = await build();
    for (const map of data.maps) {
      for (const mode of GAME_MODES) {
        const ids = map.modes[mode].exits.map((exit) => exit.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
    const gates = exitsOf(data, "factory").filter((exit) => exit.name === "Gate 3");
    expect(gates.map((exit) => exit.id)).toEqual(["f16ce849-scav", "f16ce849-pmc"]);
  });

  it("puts D-2's power lever before its button", async () => {
    const { switches } = exitIn(await build(), "reserve", "D-2");
    expect(switches).toEqual([
      { u: 0.6861, v: 0.5435, floor: 5 },
      { u: 0.6866, v: 0.8113, floor: 5 },
    ]);
  });

  it("leaves out a switch that upstream lists but has no record of", async () => {
    const data = await build(({ raw }) => {
      const exits = raw("the-lab").extracts.filter((exit) => exit.switches.length === 1);
      for (const exit of exits) exit.switches.push("gone");
    });
    expect(exitsOf(data, "the-lab")).toEqual(exitsOf(await build(), "the-lab"));
  });

  it("stops at switches that activate each other", async () => {
    const data = await build(({ raw }) => {
      const [a, b] = raw("reserve").switches.filter((one) => one.activatedBy !== false);
      const last = a ?? b!;
      const first = raw("reserve").switches.find((one) => one.id === last.activatedBy)!;
      first.activatedBy = last.id;
    });
    expect(exitIn(data, "reserve", "D-2").switches).toHaveLength(2);
  });

  it("drops the ways out that belong to other maps from Ground Zero", async () => {
    const data = await build();
    for (const mode of GAME_MODES) {
      const names = exitsOf(data, "ground-zero", mode).map((exit) => exit.name);
      expect(names).toContain("Nakatani Basement Stairs");
      expect(names).not.toContain("Scav Bunker");
      expect(names).not.toContain("Pinewood Basement");
    }
  });

  it("drops the ways out that take a Scav too from the season, where they are closed", async () => {
    const data = await build();
    const coop = (mode: GameMode) =>
      data.maps.flatMap((map) => map.modes[mode].exits).filter((exit) => exit.coop).length;
    expect([coop("pvp") > 0, coop("pve") > 0, coop("season")]).toEqual([true, true, 0]);
  });

  it("names a way out without a name after PvP's within 12 m, or says it has none", async () => {
    const rename = (x: number) =>
      build(({ raw }) => {
        const exit = raw("customs", "season").extracts.find((one) => /Dorms V-Ex/.test(one.name))!;
        exit.name = "ex_new";
        exit.position = { ...exit.position, x: exit.position.x + x };
      });
    const names = (data: MapData) => exitsOf(data, "customs", "season").map((exit) => exit.name);
    expect(names(await rename(0))).toContain("Dorms V-Ex");
    expect(names(await rename(13))).toContain(UNNAMED_EXIT);
  });

  it("leaves out a way out that is off its drawing, and fails on more than three", async () => {
    // Customs' western edge, at x -372, is the drawing's right edge. It is 1,070 m across.
    const move = (count: number, metres: number) => (raw: Captured) => {
      for (const exit of raw.raw("customs").extracts.slice(0, count)) {
        exit.position = { x: -372 - metres, y: 0, z: 0 };
      }
    };
    const { data, warnings } = await buildWarned(move(3, 200));
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toBe("maps/customs/pvp: way out Old Gas Station is off the drawing");
    const all = exitsOf(await build(), "customs").length;
    expect(exitsOf(data, "customs")).toHaveLength(all - 3);
    expect(await problemsAfter(move(4, 200))).toHaveLength(4);
    // Just past the edge is still shown.
    expect(exitsOf(await build(move(4, 100)), "customs")).toHaveLength(all);
  });

  it("has a way out of an upper floor on the ground, where the player sees it", async () => {
    expect(exitIn(await build(), "factory", "Office Window").floor).toBe(0);
  });

  it("gives no note to a Scav's way out", async () => {
    const data = await build(({ raw }) => {
      for (const exit of raw("customs").extracts) exit.faction = "scav";
    });
    expect(exitIn(data, "customs", "ZB-1013").note).toBeNull();
  });

  it.each(
    Object.entries(EXIT_NOTES).flatMap(([slug, notes]) =>
      Object.entries(notes).map(([name, note]) => ({ slug, name, note })),
    ),
  )("adds what upstream leaves out about $slug's $name", async ({ slug, name, note }) => {
    const exits = exitsOf(await build(), slug).filter((exit) => exit.name === name);
    expect(exits.filter((exit) => exit.side !== "scav").map((exit) => exit.note)).toContainEqual(
      note,
    );
    expect(exits.filter((exit) => exit.side === "scav" && exit.note !== null)).toEqual([]);
  });

  it("warns of a note that matches nothing, and of an access item without a record", async () => {
    const warn = vi.fn();
    await build(undefined, warn);
    expect(warn.mock.calls).toEqual([
      ["terminal: access item 67c033719dacd7c19f0f9f46 is not in the items document"],
    ]);
    warn.mockClear();
    await build(({ raw }) => {
      for (const mode of GAME_MODES) {
        const map = raw("customs", mode);
        map.extracts = map.extracts.filter((exit) => exit.name !== "ZB-1013");
      }
      raw("shoreline").transits = raw("shoreline").transits.filter((_, index) => index !== 1);
    }, warn);
    expect(warn).toHaveBeenCalledWith("no way out matches the note for customs: ZB-1013");
    expect(warn).toHaveBeenCalledWith("no transit leads to terminal, which has a note");
  });

  it("takes transits to one map together, and says what the map asks for", async () => {
    const data = await build();
    const { transits } = mapIn(data, "woods");
    expect(transits.map(({ to, spots }) => [to, spots.length])).toEqual([
      ...[
        ["factory", 1],
        ["reserve", 1],
        ["lighthouse", 1],
        ["customs", 1],
      ],
      ["end-of-the-line", 2],
    ]);
    expect(transits.at(-1)).toMatchObject({ need: "Opens once a quest unlocks it", pmcOnly: true });
    expect(transits[0]).toMatchObject({ need: null, pmcOnly: false });
    expect(mapIn(data, "factory").transits.map(({ to }) => to)).toContain("the-lab");
  });

  it("reads locks by key, hidden stashes and access items", async () => {
    const data = await build();
    const { modes, stashes } = mapIn(data, "customs");
    const names = modes.pvp.locks.map((lock) => lock.key);
    expect(names).toEqual([...names].sort());
    expect(modes.pvp.locks.find((lock) => lock.key === "Dorm room 114 key")!.spots).toEqual([
      { u: 0.4341, v: 0.8613, floor: 0 },
    ]);
    expect(new Set(modes.pvp.locks.map((lock) => lock.item)).size).toBe(names.length);
    // The capture's other container is not one.
    const { raw } = await captured();
    expect(stashes).toHaveLength(raw("customs").lootContainers.length - 1);
    expect(mapIn(data, "the-lab").modes.pvp.access).toEqual(["TerraGroup Labs access keycard"]);
    expect(mapIn(data, "terminal").modes.pve.access).toEqual([]);
  });

  it("holds where the captured quests are done", async () => {
    const { places } = await build();
    // "Provide Viewership": the first camera, in the industrial plant.
    expect(places["675c1c87caddcfa893af10e9"]).toEqual([
      expect.objectContaining({ map: "customs" }),
    ]);
    const customs = Object.values(places).filter((spots) => spots.some((s) => s.map === "customs"));
    expect(customs.length).toBeGreaterThan(25);
  });
});

describe("buildMapData over documents that changed", () => {
  it("leaves out a lock whose key has no item, or that has no key, and keeps the rest", async () => {
    const spots = (data: MapData) =>
      mapIn(data, "customs").modes.pvp.locks.reduce((sum, lock) => sum + lock.spots.length, 0);
    const before = spots(await build());
    const { data, warnings } = await buildWarned(({ raw }) => {
      raw("customs").locks[0]!.key = "gone";
    });
    expect(warnings).toEqual(["customs: key gone is not in the items document"]);
    expect(spots(data)).toBe(before - 1);
    const keyless = await buildWarned(({ raw }) => {
      raw("customs").locks[0]!.key = null;
    });
    expect(keyless.warnings).toEqual([]);
    expect(spots(keyless.data)).toBe(before - 1);
  });

  it("fails on a document that isn't the map of records it was", async () => {
    const problems = await problemsAfter(({ docs, modes }) => {
      Object.assign(docs.items, { items: [] });
      Object.assign(docs.tasks, { tasks: null });
      Object.assign(modes.pve.document, { mobs: undefined });
    });
    expect(problems).toEqual([
      "items: expected `items` map",
      "maps/pve: expected `mobs` map",
      "tasks: expected `tasks` map",
    ]);
  });

  it("fails on items without a date", async () => {
    const problems = await problemsAfter(({ docs }) => {
      for (const item of Object.values(docs.items.items)) Object.assign(item!, { updated: null });
    });
    expect(problems).toContain("items: no item carries an `updated` timestamp");
  });

  it("fails on a map it can't read, and reports it once", async () => {
    const problems = await problemsAfter(({ raw, modes }) => {
      Object.assign(raw("woods", "pve"), { locks: "none" });
      Object.assign(raw("customs"), { raidDuration: 0 });
      modes.season.document.maps["new"] = { id: "new" };
    });
    expect(problems).toHaveLength(3);
    expect(problems).toContainEqual(expect.stringContaining("maps/pve/woods"));
    expect(problems).toContainEqual(expect.stringContaining("maps/pvp/customs"));
    expect(problems).toContainEqual(expect.stringContaining("maps/season/new"));
  });

  it("fails when the version of Ground Zero that it shows is gone", async () => {
    const problems = await problemsAfter(({ raw }) => {
      raw("ground-zero-21").normalizedName = "ground-zero-30";
    });
    expect(problems).toContain("maps/pvp: no map is called ground-zero-21");
  });

  it("fails on a transit to a map that upstream doesn't have", async () => {
    const problems = await problemsAfter(({ raw }) => {
      raw("woods").transits[0]!.map = "gone";
    });
    expect(problems).toEqual(["maps/woods: a transit leads to gone, not in the maps document"]);
  });

  it("fails on a boss without a record, and on a key without a name", async () => {
    const problems = await problemsAfter(({ docs, raw }) => {
      raw("customs").bosses[0]!.mob = "bossGone";
      const key = raw("customs").locks.find((lock) => lock.key !== null)!.key!;
      Object.assign(docs.items.items[key]!, { name: null });
    });
    expect(problems).toHaveLength(2);
    expect(problems).toContainEqual(expect.stringContaining("mobs/bossGone"));
    expect(problems).toContainEqual(expect.stringMatching(/^items\/.*name/));
  });

  it("fails on two ways out of one side with one id", async () => {
    const problems = await problemsAfter(({ raw }) => {
      const [first, second] = raw("woods").extracts.filter((exit) => exit.faction === "pmc");
      second!.id = first!.id;
    });
    expect(problems).toEqual([expect.stringMatching(/^maps\/woods\/pvp: .* is used twice$/)]);
  });

  it("orders keys with one name by their ids", async () => {
    const data = await build(({ docs }) => {
      for (const item of Object.values(docs.items.items)) Object.assign(item!, { name: "Key" });
    });
    const ids = mapIn(data, "customs").modes.pvp.locks.map((lock) => lock.item);
    expect(ids.length).toBeGreaterThan(1);
    expect(ids).toEqual([...ids].sort());
  });

  it("says nothing of a map's players when upstream doesn't", async () => {
    const data = await build(({ raw }) => {
      raw("woods").players = null;
    });
    expect(mapIn(data, "woods").players).toBe("");
  });

  it("fails on a price that has no item", async () => {
    const problems = await problemsAfter(({ raw }) => {
      raw("woods").extracts.find((exit) => exit.transferItem)!.transferItem!.item = "away";
    });
    expect(problems).toEqual([
      expect.stringMatching(/^maps\/woods\/pvp: way out .*: item away is not in the items/),
    ]);
  });

  it("gives a mode PvP's records of a map it lacks", async () => {
    const { data, warnings } = await buildWarned(({ raw, modes }) => {
      const maps = modes.pve.document.maps;
      delete maps[raw("woods", "pve").id];
    });
    expect(warnings).toEqual(["woods: pve lacks it, so it has PvP's"]);
    const { pvp, pve } = mapIn(data, "woods").modes;
    expect(pve).toEqual(pvp);
  });

  it("leaves out a map that only another mode has", async () => {
    const { data, warnings } = await buildWarned(({ raw, modes }) => {
      const maps = modes.season.document.maps;
      maps["new"] = { ...raw("woods", "season"), id: "new", normalizedName: "suburbs" };
    });
    expect(warnings).toEqual(["suburbs: only season has this map, so it is left out"]);
    expect(data).toEqual(await build());
  });

  it("fails on a drawing whose map is gone, and on a map without ways out", async () => {
    const problems = await problemsAfter(({ raw }) => {
      raw("woods").normalizedName = "forest";
      raw("customs", "pve").extracts = [];
    });
    expect(problems).toContain("maps: no map is called woods, which has a drawing");
    expect(problems).toContain("maps/customs/pve: no ways out");
  });

  it("only warns of a map without bosses", async () => {
    const { warnings } = await buildWarned(({ raw }) => {
      raw("customs", "pve").bosses = [];
    });
    expect(warnings).toEqual(["maps/customs/pve: no bosses"]);
  });

  it("checks the names of hidden stashes, and of no other container", async () => {
    type Named = Record<string, { name: string }>;
    const rename = (isStash: boolean) => (raw: Captured) => {
      for (const one of Object.values(raw.modes.pvp.document.lootContainers as Named)) {
        if (/cache$/.test(one.name) === isStash) one.name = "container_key";
      }
    };
    await expect(build(rename(false))).resolves.toBeDefined();
    expect(await problemsAfter(rename(true))).toEqual([
      "lootContainers: none is called Buried barrel cache",
      "lootContainers: none is called Ground cache",
    ]);
  });

  it("offers two modes when the season is over, and gives its records PvP's content", async () => {
    const { docs, modes } = await captured();
    const warn = vi.fn();
    const data = buildMapData(docs, { ...modes, season: null }, "fixtures", warn);
    expect(data.gameModes).toEqual(["pvp", "pve"]);
    for (const map of data.maps) expect(map.modes.season).toEqual(map.modes.pvp);
    expect(warn).toHaveBeenCalledWith("season: upstream has no maps for it, so it is left out");
  });

  it("fails on a map or a boss whose name is still a key", async () => {
    const problems = await problemsAfter(({ raw, modes }) => {
      raw("woods").name = "woods_name";
      (modes.season.document.mobs["bossBully"] as { name: string }).name = "boss_bully";
    });
    expect(problems).toEqual([
      expect.stringMatching(/^maps\/woods: name is still its translation key/),
      expect.stringMatching(/^mobs\/bossBully: name is still its translation key/),
    ]);
  });

  it("reads only the names of maps it holds another version of", async () => {
    await expect(
      build(({ raw }) => {
        Object.assign(raw("the-lab-dark"), { extracts: "nonsense", bosses: null });
      }),
    ).resolves.toBeDefined();
  });

  it("holds an upstream build to its floors", async () => {
    const { docs, modes } = await captured();
    expect(() => buildMapData(docs, modes, "upstream")).toThrow(/below the floor of/);
    const counts = mapCounts(await build());
    expect(Object.keys(counts).sort()).toEqual(Object.keys(MAP_FLOORS).sort());
    for (const floor of Object.values(MAP_FLOORS)) expect(floor).toBeGreaterThan(0);
  });

  it("holds the season to its floors only while there is one", async () => {
    const { docs, modes } = await captured();
    /** The counts an upstream build reports when the maps have no locks. */
    const below = (season: Captured["modes"]["season"] | null) => {
      for (const { document } of Object.values(modes)) {
        for (const map of Object.values(document.maps) as RawMap[])
          Object.assign(map, { locks: [] });
      }
      try {
        buildMapData(docs, { ...modes, season }, "upstream");
      } catch (error) {
        if (error instanceof SnapshotDriftError) return error.problems.join("\n");
        throw error;
      }
      return "";
    };
    expect(below(modes.season)).toMatch(/pvpLocks[^]*seasonLocks/);
    expect(below(null)).toMatch(/pvpLocks/);
    expect(below(null)).not.toMatch(/season/);
  });
});
