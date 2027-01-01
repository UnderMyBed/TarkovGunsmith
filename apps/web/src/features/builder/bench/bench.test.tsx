// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { staticBuilderDataSource, type BuilderDataSource } from "@tarkov/data";
import { capturedBench } from "../../../test/bench.js";
import { cardFor, fittedParts, isLocked, optionFor, statOf } from "../../../test/build-page.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { stubMatchMedia } from "../../../test/match-media.js";
import { renderRoute } from "../../../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../../../test/saved-build.js";

/* The build page on the 24-part M4A1 it is designed against, through the real `/builds/:id` route:
 * the player is level 26 with every trader at LL2. */

let builderData: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  builderData = staticBuilderDataSource(snapshot, prices);
});

beforeEach(() => {
  setTestProfile(LL2_PROFILE);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

async function open(attachments: Readonly<Record<string, string>> = M4A1_24) {
  const path = saveTestBuild({ weaponId: M4A1, attachments, name: "Night M4" });
  await renderRoute(path, { builderData });
  await waitFor(() => expect(fittedParts()).toHaveLength(Object.keys(attachments).length));
  return userEvent.setup();
}

const fit = (name: RegExp) => within(optionFor(name)).getByRole("button", { name: /^Fit / });
const undo = () => screen.getByRole("button", { name: "Undo" });
const tray = () => screen.getByRole("region", { name: "Set aside" });
const MK10 = /Alexander Arms MK10/;

describe("the board", () => {
  it("groups every part and open slot by area, and says what each part does", async () => {
    await open();
    const zone = (name: string) => within(screen.getByRole("region", { name }));
    expect(zone("Barrel").getAllByRole("listitem")).toHaveLength(4);
    expect(zone("Handguard, lights").getAllByRole("listitem")).toHaveLength(10);
    expect(zone("Handguard, lights").getByText("2 open")).toBeInTheDocument();
    expect(cardFor("Barrel:")).toHaveTextContent(/^BarrelAR-15 10.3"−2 −5.2%$/);
    expect(cardFor("Barrel:")).toHaveAccessibleName('Barrel: AR-15 10.3", −2 ergo, −5.2% recoil');
    // A part on another area's part says where it sits.
    expect(cardFor("Sight: MPR45")).toHaveAccessibleName("Sight: MPR45, On LVOA-S, −1 ergo");
    expect(cardFor("Magazine:")).toHaveTextContent("Can't buy yet");
    expect(cardFor("Magazine:")).toHaveAccessibleName("Magazine: PMAG D60, Needs Mechanic LL4");
    expect(cardFor("Add latch")).toHaveTextContent("1 fit");
  });

  it("is one list to the keyboard: arrows move, Enter opens, Escape comes back", async () => {
    const user = await open();
    cardFor("Barrel:").focus();
    await user.keyboard("{ArrowLeft}");
    expect(cardFor("Muzzle: DT Hybrid")).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowRight}{ArrowUp}");
    expect(cardFor("Barrel:")).toHaveFocus();
    await user.keyboard("{End}");
    expect(cardFor("Stock:")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(cardFor("Sight: BRAVO4")).toHaveFocus();
    cardFor("Barrel:").focus();
    // One stop for the whole board.
    await user.tab();
    expect(screen.getByRole("region", { name: "All parts" })).not.toContainElement(
      document.activeElement as HTMLElement,
    );
    await user.tab({ shift: true });
    expect(cardFor("Barrel:")).toHaveFocus();
    await user.keyboard("{Enter}");
    const panel = screen.getByRole("region", { name: "Barrel: parts that fit" });
    expect(panel).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(cardFor("Barrel:")).toHaveFocus();
  });

  it("locks a part from its panel, marks it on the board, and undo unlocks it", async () => {
    const user = await open();
    await user.click(cardFor("Stock:"));
    await user.click(screen.getByRole("button", { name: "Lock UBR GEN2" }));
    expect(screen.getByRole("button", { name: "Unlock UBR GEN2" })).toBeInTheDocument();
    expect(isLocked(cardFor("Stock:"))).toBe(true);
    expect(cardFor("Stock:")).toHaveAccessibleName(/, Locked$/);
    await user.click(undo());
    expect(screen.getByRole("button", { name: "Lock UBR GEN2" })).toBeInTheDocument();
    expect(isLocked(cardFor("Stock:"))).toBe(false);
    expect(undo()).toBeDisabled();
  });
});

describe("swapping a part", () => {
  it("fits at once when nothing else comes off, and says so", async () => {
    const user = await open();
    await user.click(cardFor("Pistol grip:"));
    await user.click(fit(/Magpul MOE pistol grip/));
    expect(cardFor("Pistol grip:")).toHaveTextContent("MOE");
    expect(screen.getByText(/^Fitted the .*MOE.*\.$/)).toBeInTheDocument();
    // Undo covers a straight swap, so the old part is not set aside.
    expect(screen.queryByRole("region", { name: "Set aside" })).not.toBeInTheDocument();
    await user.click(undo());
    expect(cardFor("Pistol grip:")).toHaveTextContent("GRAL-S");
  });

  it("asks before other parts come off, naming them, and cancelling changes nothing", async () => {
    const user = await open();
    await user.click(cardFor("Handguard:"));
    expect(optionFor(MK10)).toHaveTextContent("Takes off 10 other parts");
    await user.click(fit(MK10));
    const ask = screen.getByRole("alertdialog", {
      name: "10 parts come off if you fit the MK10 RL",
    });
    expect(within(ask).getByRole("button", { name: "Fit it, set 11 aside" })).toHaveFocus();
    expect(ask).toHaveTextContent("Ergonomics69.2 to 59.5 (worse)");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Handguard: parts that fit" })).toHaveFocus();
    expect(fittedParts()).toHaveLength(24);
    expect(undo()).toBeDisabled();
  });

  it("sets them aside, and one refit brings every part back", async () => {
    const user = await open();
    await user.click(cardFor("Handguard:"));
    await user.click(fit(MK10));
    await user.click(screen.getByRole("button", { name: "Fit it, set 11 aside" }));
    expect(fittedParts()).toHaveLength(14);
    expect(tray()).toHaveTextContent("LVOA-SWith 10 parts on itTakes the place of MK10 RL");
    expect(statOf("Ergonomics")).toHaveTextContent("59.5");

    await user.click(within(tray()).getByRole("button", { name: "Refit LVOA-S" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(fittedParts()).toHaveLength(24);
    expect(statOf("Ergonomics")).toHaveTextContent("69.2");

    await user.click(undo());
    await user.click(undo());
    expect(fittedParts()).toHaveLength(24);
    expect(screen.queryByRole("region", { name: "Set aside" })).not.toBeInTheDocument();
  });

  it("warns first about a locked part that would come off", async () => {
    const user = await open();
    await user.click(cardFor("Sight or mount: PK-06"));
    await user.click(screen.getByRole("button", { name: "Lock PK-06" }));
    await user.click(cardFor("Handguard:"));
    await user.click(fit(MK10));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "You locked PK-06. It comes off too.",
    );
  });

  it("takes a part off with everything on it, and the tray clears", async () => {
    const user = await open();
    await user.click(cardFor("Sight: BRAVO4"));
    await user.click(screen.getByRole("button", { name: "Take off" }));
    expect(fittedParts()).toHaveLength(21);
    expect(cardFor("Add sight")).toHaveAttribute("aria-pressed", "true");
    expect(tray()).toHaveTextContent("BRAVO4With AMM and T-1Fits MUR-1S");
    await user.click(within(tray()).getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("region", { name: "Set aside" })).not.toBeInTheDocument();
    expect(cardFor("Add sight")).toHaveFocus();
  });

  it("drops the question when undo takes away the slot it was about", async () => {
    const user = await open();
    await user.click(cardFor("Upper receiver:"));
    await user.click(screen.getByRole("button", { name: "Take off" }));
    expect(screen.getByText(/^Took off the MUR-1S and the \d+ parts on it\.$/)).toBeInTheDocument();
    await user.click(within(tray()).getByRole("button", { name: "Refit MUR-1S" }));
    await user.click(cardFor("Handguard:"));
    await user.click(fit(MK10));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(undo());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(cardFor("Add upper receiver")).toBeInTheDocument();
    expect(screen.getByText("Change undone. 1 left to undo.")).toBeInTheDocument();
  });

  it("drops the question when a preset replaces the build, and undo does not ask it again", async () => {
    const user = await open();
    await user.click(cardFor("Handguard:"));
    await user.click(fit(MK10));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Preset"), "Empty");
    await user.click(screen.getByRole("button", { name: "Replace" }));
    await user.click(undo());
    expect(fittedParts()).toHaveLength(24);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(undo()).toBeDisabled();
  });

  it("says what the price in a question leaves out", async () => {
    const user = await open();
    await user.click(cardFor("Handguard:"));
    await user.click(fit(MK10));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "The price leaves out the PMAG D60, which you can't buy yet.",
    );
  });

  it("keeps showing only what can be bought from one slot to the next", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Can buy now" }));
    await user.click(cardFor("Handguard:"));
    expect(screen.getByRole("button", { name: "Can buy now" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("searches, and offers the whole list again when nothing matches", async () => {
    const user = await open();
    await user.click(cardFor("Handguard:"));
    const rows = () => within(screen.getByRole("list", { name: "Handguard options" }));
    const all = rows().getAllByRole("listitem").length;
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(rows().getAllByRole("listitem")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(rows().getAllByRole("listitem")).toHaveLength(all);
  });
});

describe("problems", () => {
  it("leads from the part that can't be bought to ones that can", async () => {
    const user = await open();
    const problems = screen.getByRole("list", { name: "Problems with this build" });
    expect(problems).toHaveTextContent("PMAG D60 needs Mechanic LL4, and you have LL2.");
    expect(statOf("Price").nextElementSibling).toHaveTextContent("Without PMAG D60");
    await user.click(
      within(problems).getByRole("button", { name: "See what you can fit instead" }),
    );
    expect(screen.getByRole("heading", { level: 2, name: "Magazine" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Can buy now" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("knows a part nobody sells the player can come with the gun", async () => {
    setTestProfile({ ...LL2_PROFILE, flea: false });
    const barrel = "mod_reciever/mod_barrel";
    const { presets } = await capturedBench(M4A1);
    const user = await open(presets[0]!.attachments);
    await user.click(cardFor("Barrel:"));
    const fitted = document.querySelector(`[data-item-id="${presets[0]!.attachments[barrel]}"]`);
    expect(fitted).toHaveTextContent("Comes with the gun");
  });

  it("says a gun with no barrel won't work, and shows no accuracy for it", async () => {
    const user = await open();
    await user.click(cardFor("Barrel:"));
    await user.click(screen.getByRole("button", { name: "Take off" }));
    expect(screen.getByRole("list", { name: "Problems with this build" })).toHaveTextContent(
      "This gun has no barrel. It won't work until you add one.",
    );
    expect(statOf("Accuracy, MOA")).toHaveTextContent("None");
  });

  it("shows no accuracy with the part that holds the barrel off either", async () => {
    const user = await open();
    await user.click(cardFor("Upper receiver:"));
    await user.click(screen.getByRole("button", { name: "Take off" }));
    expect(statOf("Accuracy, MOA")).toHaveTextContent("None");
  });
});

describe("with room for one column", () => {
  let media: ReturnType<typeof stubMatchMedia>;
  beforeEach(() => {
    media = stubMatchMedia(true);
  });
  afterEach(() => media.restore());

  it("takes turns between the parts and the panel, and comes back to the part", async () => {
    const user = await open();
    expect(screen.queryByRole("region", { name: /parts that fit$/ })).not.toBeInTheDocument();
    await user.click(cardFor("Pistol grip:"));
    expect(screen.queryByRole("region", { name: "All parts" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pistol grip: parts that fit" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "All parts" }));
    expect(cardFor("Pistol grip:")).toHaveFocus();

    await user.click(cardFor("Pistol grip:"));
    await user.click(fit(/Magpul MOE pistol grip/));
    expect(cardFor("Pistol grip: MOE")).toHaveFocus();
  });

  it("asks in the panel, for a refit from the tray too", async () => {
    const user = await open();
    await user.click(cardFor("Handguard:"));
    await user.click(fit(MK10));
    await user.click(screen.getByRole("button", { name: "Fit it, set 11 aside" }));
    expect(cardFor("Handguard: MK10")).toHaveFocus();
    await user.click(within(tray()).getByRole("button", { name: "Refit LVOA-S" }));
    expect(fittedParts()).toHaveLength(24);
  });
});
