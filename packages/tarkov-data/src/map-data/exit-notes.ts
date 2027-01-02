import type { ExitNote } from "./types.js";

/*
 * What upstream leaves out about ways out, kept by hand. Generation warns of one that no longer
 * matches anything.
 */

interface NoteFields {
  readonly bring?: readonly string[];
  readonly saysSwitch?: boolean;
}
const note = (text: string, tag: string, more: NoteFields = {}): ExitNote => ({
  text,
  tag,
  bring: more.bring ?? [],
  saysSwitch: more.saysSwitch ?? false,
});

const climb = note("Needs a Red Rebel ice pick and paracord, and no body armor", "ice pick", {
  bring: ["Red Rebel ice pick", "Paracord"],
});
const factoryKey = note("Needs the Factory emergency exit key", "key", {
  bring: ["Factory emergency exit key"],
});
const train = note("Only there for part of the raid", "timed");
const noBackpack = note("No backpack", "no backpack");
const labElevator = note("Turn its power on in the basement, then call the elevator", "power", {
  saysSwitch: true,
});

/** By map slug, then by the way out's name as upstream has it. They are for PMCs. */
export const EXIT_NOTES: Readonly<Record<string, Readonly<Record<string, ExitNote>>>> = {
  customs: {
    "ZB-1013": note("Needs the ZB-1013 key", "key", { bring: ["ZB-1013 key"] }),
  },
  "end-of-the-line": {
    "Flooded Basement": note("Drain the water first, and no backpack", "no backpack"),
  },
  factory: { Cellars: factoryKey, "Med Tent Gate": factoryKey },
  icebreaker: {
    Helicopter: note("Fire a green flare", "flare", { bring: ["Green flare"] }),
  },
  interchange: {
    "Saferoom Exfil": note(
      "Turn on the power station, flush the urinal in Burger Spot, open the door with the Object #11SR keycard, then press the button",
      "power, keycard",
      { bring: ["Object #11SR keycard"], saysSwitch: true },
    ),
  },
  lighthouse: { "Mountain Pass": climb, "Armored Train": train },
  reserve: { "Cliff Descent": climb, "Sewer Manhole": noBackpack, "Armored Train": train },
  shoreline: { "Climber's Trail": climb },
  "the-lab": {
    "Cargo Elevator": labElevator,
    "Main Elevator": labElevator,
    "Medical Block Elevator": labElevator,
    "Ventilation Shaft": noBackpack,
  },
  "the-labyrinth": { "The Way Up": note("Opens 15 minutes into the raid", "timed") },
};

/** What a map asks of anyone who comes by transit, by its slug. Only PMCs may go to one of these. */
export const TRANSIT_NEEDS: Readonly<Record<string, string>> = {
  "end-of-the-line": "Opens once a quest unlocks it",
  icebreaker: "Needs a Sudak-Tudak marine repair kit",
  terminal: "Needs an access pass, and only opens from 21:00 to 06:00",
  "the-lab": "Needs a TerraGroup Labs access keycard",
  "the-labyrinth": "Needs a Labrys access keycard and the Knossos LLC facility key",
};
